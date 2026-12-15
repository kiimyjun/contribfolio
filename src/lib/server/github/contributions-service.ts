import "server-only";
import type { Octokit } from "octokit";
import {
  CONTRIBUTION_LIMIT,
  CONTRIBUTION_PAGE_SIZE,
  type ContributionCategory,
  type ContributionCounts,
  type ContributionItem,
  type ContributionKind,
  type ContributionQuery,
  type ContributionSnapshot,
  type ContributionsData,
  type ProjectContributions,
} from "@/lib/github/contributions";
import { normalizeGitHubUsername } from "@/lib/github/username";
import {
  createErrorResponse,
  GitHubApiError,
  mapGitHubError,
  publicError,
} from "@/lib/server/github/errors";

type SearchEndpoint = Octokit["rest"]["search"]["issuesAndPullRequests"];
type Search = (
  options: NonNullable<Parameters<SearchEndpoint>[0]>,
) => ReturnType<SearchEndpoint>;
type SearchItem = Awaited<ReturnType<SearchEndpoint>>["data"]["items"][number];
type SnapshotLookup = (username: string) => Promise<ContributionSnapshot>;

function contributionItem(
  item: SearchItem,
  username: string,
  kind: ContributionKind,
): ContributionItem | null {
  let repositoryUrl: URL;
  try {
    repositoryUrl = new URL(item.repository_url);
  } catch {
    return null;
  }
  const match = repositoryUrl.pathname.match(
    /^\/repos\/([a-z\d-]+)\/([a-z\d_.-]+)$/i,
  );
  if (
    repositoryUrl.protocol !== "https:" ||
    repositoryUrl.hostname !== "api.github.com" ||
    !match ||
    match[1].toLowerCase() === username ||
    item.user?.login.toLowerCase() !== username ||
    item.repository?.private === true ||
    (item.repository?.visibility && item.repository.visibility !== "public") ||
    Boolean(item.pull_request) !== (kind === "pr") ||
    !Number.isSafeInteger(item.number) ||
    item.number < 1 ||
    !["open", "closed"].includes(item.state) ||
    !Number.isFinite(Date.parse(item.created_at)) ||
    !Number.isFinite(Date.parse(item.updated_at))
  )
    return null;

  const repository = `${match[1]}/${match[2]}`;
  const url = `https://github.com/${repository}`;
  const mergedAt = item.pull_request?.merged_at;
  const merged =
    kind === "issue"
      ? false
      : typeof mergedAt === "string" && Number.isFinite(Date.parse(mergedAt))
        ? true
        : mergedAt === null || item.state === "open"
          ? false
          : null;

  return {
    id: `${kind}:${repository.toLowerCase()}#${item.number}`,
    repository,
    repositoryUrl: url,
    number: item.number,
    title: item.title,
    kind,
    status: merged === true ? "merged" : (item.state as "open" | "closed"),
    merged,
    url: `${url}/${kind === "pr" ? "pull" : "issues"}/${item.number}`,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    mergedAt: merged === true ? mergedAt! : null,
  };
}

export async function loadContributionCategory(
  input: string,
  kind: ContributionKind,
  search: Search,
): Promise<ContributionCategory> {
  const username = normalizeGitHubUsername(input);
  if (!username) throw new GitHubApiError("INVALID_USERNAME");
  const unique = new Map<string, ContributionItem>();
  let matchedCount = 0;
  let scannedCount = 0;
  let omittedCount = 0;
  let incompleteResults = false;

  try {
    for (let page = 1; page <= CONTRIBUTION_LIMIT / 100; page++) {
      const { data } = await search({
        q: `is:${kind} is:public author:${username} -user:${username}`,
        sort: "created",
        order: "desc",
        per_page: 100,
        page,
        headers: { "X-GitHub-Api-Version": "2026-03-10" },
      });
      if (page === 1) matchedCount = data.total_count;
      else if (matchedCount !== data.total_count) incompleteResults = true;
      incompleteResults ||= data.incomplete_results;
      scannedCount += data.items.length;
      for (const raw of data.items) {
        const item = contributionItem(raw, username, kind);
        if (!item || unique.has(item.id)) {
          omittedCount++;
          continue;
        }
        unique.set(item.id, item);
      }
      if (scannedCount >= matchedCount || data.items.length < 100) break;
    }
  } catch (error) {
    throw mapGitHubError(error);
  }

  const items = [...unique.values()];
  return {
    items,
    coverage: {
      status:
        !incompleteResults && omittedCount === 0 && scannedCount >= matchedCount
          ? "complete"
          : "partial",
      matchedCount,
      collectedCount: items.length,
      limit: CONTRIBUTION_LIMIT,
      incompleteResults,
      omittedCount,
      fetchedAt: new Date().toISOString(),
    },
  };
}

export function buildContributionSnapshot(
  username: string,
  prs: PromiseSettledResult<ContributionCategory>,
  issues: PromiseSettledResult<ContributionCategory>,
): ContributionSnapshot {
  function category(
    result: PromiseSettledResult<ContributionCategory>,
  ): ContributionCategory {
    if (result.status === "fulfilled") return result.value;
    return {
      items: [],
      coverage: {
        status: "unavailable",
        matchedCount: null,
        collectedCount: 0,
        limit: CONTRIBUTION_LIMIT,
        incompleteResults: false,
        omittedCount: 0,
        fetchedAt: null,
        error: publicError(mapGitHubError(result.reason)),
      },
    };
  }
  if (prs.status === "rejected" && issues.status === "rejected")
    throw mapGitHubError(prs.reason);
  return { username, prs: category(prs), issues: category(issues) };
}

export function parseContributionQuery(
  params: URLSearchParams,
): ContributionQuery {
  for (const key of params.keys()) {
    if (
      !["page", "kind", "repository"].includes(key) ||
      params.getAll(key).length !== 1
    ) {
      throw new GitHubApiError("INVALID_QUERY");
    }
  }
  const rawPage = params.get("page") ?? "1";
  const page = Number(rawPage);
  const kind = params.get("kind") ?? "all";
  const repository = params.get("repository")?.toLowerCase() || null;
  if (
    !/^[1-9]\d*$/.test(rawPage) ||
    !Number.isSafeInteger(page) ||
    page > Math.ceil((CONTRIBUTION_LIMIT * 2) / CONTRIBUTION_PAGE_SIZE) ||
    !["all", "pr", "merged", "issue"].includes(kind) ||
    (repository !== null &&
      !/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/[a-z\d_.-]{1,100}$/i.test(
        repository,
      ))
  )
    throw new GitHubApiError("INVALID_QUERY");
  return { page, kind: kind as ContributionQuery["kind"], repository };
}

export function buildContributionsPage(
  snapshot: ContributionSnapshot,
  query: ContributionQuery,
): ContributionsData {
  const prAvailable = snapshot.prs.coverage.status !== "unavailable";
  const issueAvailable = snapshot.issues.coverage.status !== "unavailable";
  const items = [...snapshot.prs.items, ...snapshot.issues.items].sort(
    (a, b) =>
      Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
      a.id.localeCompare(b.id),
  );
  const emptyCounts = (): ContributionCounts => ({
    prs: prAvailable ? 0 : null,
    mergedPrs: prAvailable ? 0 : null,
    issues: issueAvailable ? 0 : null,
  });
  const summary = emptyCounts();
  const projects = new Map<string, ProjectContributions>();
  let unknownMergedCount = 0;

  for (const item of items) {
    const key = item.repository.toLowerCase();
    const project = projects.get(key) ?? {
      ...emptyCounts(),
      repository: item.repository,
      url: item.repositoryUrl,
    };
    for (const counts of [project, summary]) {
      if (item.kind === "issue") counts.issues = (counts.issues ?? 0) + 1;
      else {
        counts.prs = (counts.prs ?? 0) + 1;
        if (item.merged === null) counts.mergedPrs = null;
        else if (item.merged && counts.mergedPrs !== null) counts.mergedPrs++;
      }
    }
    if (item.kind === "pr" && item.merged === null) unknownMergedCount++;
    projects.set(key, project);
  }

  const filtered = items.filter(
    (item) =>
      (!query.repository ||
        item.repository.toLowerCase() === query.repository) &&
      (query.kind === "all" ||
        (query.kind === "merged"
          ? item.kind === "pr" && item.merged === true
          : item.kind === query.kind)),
  );
  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / CONTRIBUTION_PAGE_SIZE),
  );
  if (query.page > totalPages) throw new GitHubApiError("INVALID_QUERY");

  return {
    username: snapshot.username,
    summary,
    projects: [...projects.values()].sort(
      (a, b) =>
        (b.prs ?? 0) + (b.issues ?? 0) - ((a.prs ?? 0) + (a.issues ?? 0)) ||
        a.repository.localeCompare(b.repository),
    ),
    coverage: { prs: snapshot.prs.coverage, issues: snapshot.issues.coverage },
    unknownMergedCount,
    items: filtered.slice(
      (query.page - 1) * CONTRIBUTION_PAGE_SIZE,
      query.page * CONTRIBUTION_PAGE_SIZE,
    ),
    filters: query,
    pagination: {
      page: query.page,
      pageSize: CONTRIBUTION_PAGE_SIZE,
      totalItems: filtered.length,
      totalPages,
    },
  };
}

export async function createContributionsResponse(
  input: string,
  params: URLSearchParams,
  lookup: SnapshotLookup,
): Promise<Response> {
  try {
    const username = normalizeGitHubUsername(input);
    if (!username) throw new GitHubApiError("INVALID_USERNAME");
    const query = parseContributionQuery(params);
    const snapshot = await lookup(username);
    const contributions = buildContributionsPage(snapshot, query);
    return Response.json(
      { contributions },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return createErrorResponse(error);
  }
}
