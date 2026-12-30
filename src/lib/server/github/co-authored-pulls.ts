import "server-only";
import type { Octokit } from "octokit";
import type { SourceCount } from "@/lib/achievements/types";
import { GitHubApiError, mapUserError } from "@/lib/server/github/errors";

/** The most that one lookup reads, for each of public and private. */
const MAX_AUTHORED_PULLS = 200;
const MAX_COMMITS = 50;
const PAGE_SIZE = 100;

const headers = { "X-GitHub-Api-Version": "2026-03-10" };

export type GitHubAccount = { id: number; login: string; email: string | null };
export type Visibility = "public" | "private";

type Pull = { id: string; owner: string; repo: string; number: number };
type FoundCommit = {
  id: string;
  owner: string;
  repo: string;
  sha: string;
  visibility: Visibility;
};
type Found<T> = { items: T[]; complete: boolean };
type CommitAuthor = { email: string | null; userId: number | null };

const NOREPLY =
  /^(?:(\d+)\+)?([a-z\d-]+(?:\[bot\])?)@users\.noreply\.github\.com$/i;

function belongsTo(user: GitHubAccount, { email, userId }: CommitAuthor) {
  if (userId !== null) return userId === user.id;
  const noreply = NOREPLY.exec(email ?? "");
  if (noreply)
    return noreply[1]
      ? Number(noreply[1]) === user.id
      : noreply[2].toLowerCase() === user.login.toLowerCase();
  return Boolean(email && email.toLowerCase() === user.email?.toLowerCase());
}

/**
 * True only for one commit that names the user and at least one other author.
 * AI tools and bots are authors too: the unlock history on public profiles
 * lists PRs that were "Coauthored with @claude" and nobody else.
 */
export function isCoAuthored(user: GitHubAccount, authors: CommitAuthor[]) {
  const email = (author: CommitAuthor) => author.email?.toLowerCase() ?? null;
  const own = authors.filter((author) => belongsTo(user, author));
  const ownEmails = own.map(email);
  return (
    own.length > 0 &&
    authors.some(
      (author) =>
        !belongsTo(user, author) && !ownEmails.includes(email(author)),
    )
  );
}

/** What GitHub's `Commit.authors` lists: the author, then the trailers. */
export function authorsFromMessage(
  author: CommitAuthor,
  message: string,
): CommitAuthor[] {
  return [
    author,
    ...[...message.matchAll(/^co-authored-by:.*<([^<>\s]+)>\s*$/gim)].map(
      ([, email]) => ({ email, userId: null }),
    ),
  ];
}

/**
 * Runs `task` for every item, `limit` at a time. One failed item leaves the
 * others standing, but an ended login or a rate limit stops the rest.
 */
async function runAll<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>,
) {
  const queue = [...items];
  const results: R[] = [];
  let error: GitHubApiError | null = null;
  async function work() {
    for (let item = queue.shift(); item !== undefined; item = queue.shift())
      try {
        results.push(await task(item));
      } catch (reason) {
        const failure = mapUserError(reason);
        if (error?.code !== "SESSION_EXPIRED") error = failure;
        if (
          failure.code === "SESSION_EXPIRED" ||
          failure.code === "GITHUB_RATE_LIMITED"
        )
          queue.length = 0;
      }
  }
  await Promise.all(Array.from({ length: limit }, work));
  const failure = error as GitHubApiError | null;
  if (failure?.code === "SESSION_EXPIRED") throw failure;
  return { results, error: failure };
}

function chunk<T>(items: T[], size: number) {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

/** Nodes the user may not read come back as null, next to the readable ones. */
async function readNodes<T>(octokit: Octokit, query: string, ids: string[]) {
  try {
    const { nodes } = await octokit.graphql<{ nodes: (T | null)[] }>(query, {
      ids,
    });
    return { nodes, complete: nodes.every(Boolean) };
  } catch (error) {
    const { data, errors } = error as {
      data?: { nodes?: (T | null)[] };
      errors?: { type?: string }[];
    };
    if (errors?.some(({ type }) => type === "RATE_LIMITED"))
      throw new GitHubApiError("GITHUB_RATE_LIMITED", 60);
    if (data?.nodes) return { nodes: data.nodes, complete: false };
    throw error;
  }
}

type RunSearch = <T>(search: () => Promise<T>) => Promise<T>;

/**
 * Runs the searches of one lookup one after another. GitHub refuses an account
 * that sends several at once, before its quota is used up.
 */
function createSearchQueue(): RunSearch {
  let last: Promise<unknown> = Promise.resolve();
  return (search) => {
    const next = last.then(search);
    last = next.catch(() => {});
    return next;
  };
}

function assertSearch(data: { total_count: number; items: unknown }) {
  if (!Number.isSafeInteger(data.total_count) || !Array.isArray(data.items))
    throw new GitHubApiError("GITHUB_UNAVAILABLE");
}

// Organizations that require SSO are skipped until the user signs in there.
const skippedBySso = (received: Record<string, unknown>) =>
  String(received["x-github-sso"] ?? "").startsWith("partial-results");

/** The user's own merged PRs, newest first. */
async function listAuthoredPulls(
  octokit: Octokit,
  runSearch: RunSearch,
  login: string,
  visibility: Visibility,
): Promise<Found<Pull>> {
  const items: Pull[] = [];
  let complete = true;
  for (let page = 1; page <= MAX_AUTHORED_PULLS / PAGE_SIZE; page++) {
    const { data, headers: received } = await runSearch(() =>
      octokit.rest.search.issuesAndPullRequests({
        q: `author:${login} is:pr is:merged is:${visibility}`,
        sort: "created",
        order: "desc",
        per_page: PAGE_SIZE,
        page,
        headers,
      }),
    );
    assertSearch(data);
    for (const item of data.items) {
      const [owner, repo] = item.repository_url.split("/").slice(-2);
      items.push({ id: item.node_id, owner, repo, number: item.number });
    }
    complete =
      complete &&
      !data.incomplete_results &&
      !skippedBySso(received) &&
      data.total_count <= MAX_AUTHORED_PULLS;
    if (page * PAGE_SIZE >= data.total_count) break;
  }
  return { items, complete };
}

/**
 * Commits that may pair the user with someone else in another person's PR.
 * GitHub's author filters leave co-authors out, so those are found through the
 * address in the trailer. Search covers default branches only. Public and
 * private commits come from the same searches to keep their number low.
 */
async function findPairedCommits(
  octokit: Octokit,
  runSearch: RunSearch,
  user: GitHubAccount,
): Promise<Found<FoundCommit>> {
  const addresses = [`${user.login}@users.noreply.github.com`];
  if (user.email && /^[^\s"\\]+@[^\s"\\]+$/.test(user.email))
    addresses.push(user.email);
  const commits = new Map<string, FoundCommit>();
  let complete = true;
  for (const terms of [
    addresses.map((address) => `"${address}"`).join(" OR "),
    `author:${user.login} "co-authored-by"`,
  ]) {
    const { data, headers: received } = await runSearch(() =>
      octokit.rest.search.commits({
        q: terms,
        sort: "author-date",
        order: "desc",
        per_page: PAGE_SIZE,
        headers,
      }),
    );
    assertSearch(data);
    for (const { node_id: id, sha, repository } of data.items)
      commits.set(id, {
        id,
        sha,
        owner: repository.owner.login,
        repo: repository.name,
        visibility: repository.private ? "private" : "public",
      });
    complete =
      complete &&
      !data.incomplete_results &&
      !skippedBySso(received) &&
      data.total_count <= PAGE_SIZE;
  }
  return { items: [...commits.values()], complete };
}

type Reader = {
  /** The merged PRs that brought the commits into the repository. */
  findPulls(octokit: Octokit, commits: FoundCommit[]): Promise<ReadResult>;
  /** The PRs with at least one co-authored commit of the user. */
  findPaired(
    octokit: Octokit,
    user: GitHubAccount,
    pulls: Pull[],
  ): Promise<ReadResult>;
};
type ReadResult = {
  pulls: Pull[];
  complete: boolean;
  error: GitHubApiError | null;
};

function combine({
  results,
  error,
}: {
  results: Found<Pull>[];
  error: GitHubApiError | null;
}): ReadResult {
  return {
    pulls: results.flatMap(({ items }) => items),
    complete: !error && results.every(({ complete }) => complete),
    error,
  };
}

const COMMIT_PULLS = `query ($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Commit {
      associatedPullRequests(first: 5) { nodes { id merged } }
    }
  }
}`;
const PULL_AUTHORS = `query ($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on PullRequest {
      id
      commits(first: ${PAGE_SIZE}) {
        pageInfo { hasNextPage }
        nodes {
          commit {
            authors(first: 10) { nodes { email user { databaseId } } }
          }
        }
      }
    }
  }
}`;
type CommitPullsNode = {
  associatedPullRequests: { nodes: { id: string; merged: boolean }[] } | null;
};
type PullAuthorsNode = {
  id: string;
  commits: {
    pageInfo: { hasNextPage: boolean };
    nodes: {
      commit: {
        authors: {
          nodes: {
            email: string | null;
            user: { databaseId: number } | null;
          }[];
        };
      };
    }[];
  };
};

/**
 * Public repositories are read through GraphQL, where `Commit.authors` already
 * links addresses to accounts and one request covers many PRs. Larger batches
 * than these run into GitHub's 10-second limit.
 */
const publicReader: Reader = {
  async findPulls(octokit, commits) {
    const batches = chunk(commits, 10);
    return combine(
      await runAll(batches, 5, async (batch) => {
        const { nodes, complete } = await readNodes<CommitPullsNode>(
          octokit,
          COMMIT_PULLS,
          batch.map(({ id }) => id),
        );
        return {
          complete,
          items: nodes
            .flatMap((node) => node?.associatedPullRequests?.nodes ?? [])
            .filter(({ merged }) => merged)
            .map(({ id }) => ({ id, owner: "", repo: "", number: 0 })),
        };
      }),
    );
  },
  async findPaired(octokit, user, pulls) {
    const byId = new Map(pulls.map((pull) => [pull.id, pull]));
    return combine(
      await runAll(chunk(pulls, 25), 4, async (batch) => {
        const { nodes, complete } = await readNodes<PullAuthorsNode>(
          octokit,
          PULL_AUTHORS,
          batch.map(({ id }) => id),
        );
        const read = nodes.flatMap((node) =>
          node
            ? {
                pull: byId.get(node.id)!,
                paired: node.commits.nodes.some(({ commit }) =>
                  isCoAuthored(
                    user,
                    commit.authors.nodes.map((author) => ({
                      email: author.email,
                      userId: author.user?.databaseId ?? null,
                    })),
                  ),
                ),
                more: node.commits.pageInfo.hasNextPage,
              }
            : [],
        );
        return {
          items: read.filter(({ paired }) => paired).map(({ pull }) => pull),
          complete:
            complete && read.every(({ paired, more }) => paired || !more),
        };
      }),
    );
  },
};

/**
 * GitHub does not document which permission GraphQL needs for private commits.
 * These two REST endpoints are documented to work with "Pull requests: read",
 * so the app never has to ask for access to repository contents.
 */
const privateReader: Reader = {
  async findPulls(octokit, commits) {
    return combine(
      await runAll(commits, 8, async ({ owner, repo, sha }) => {
        const { data } =
          await octokit.rest.repos.listPullRequestsAssociatedWithCommit({
            owner,
            repo,
            commit_sha: sha,
            per_page: 10,
            headers,
          });
        return {
          complete: true,
          items: data
            .filter((pull) => pull.merged_at)
            .map(({ node_id: id, number }) => ({ id, owner, repo, number })),
        };
      }),
    );
  },
  async findPaired(octokit, user, pulls) {
    return combine(
      await runAll(pulls, 8, async (pull) => {
        const { data } = await octokit.rest.pulls.listCommits({
          owner: pull.owner,
          repo: pull.repo,
          pull_number: pull.number,
          per_page: PAGE_SIZE,
          headers,
        });
        const paired = data.some(({ author, commit }) =>
          isCoAuthored(
            user,
            authorsFromMessage(
              {
                email: commit.author?.email ?? null,
                userId: author?.id ?? null,
              },
              commit.message,
            ),
          ),
        );
        return {
          items: paired ? [pull] : [],
          complete: paired || data.length < PAGE_SIZE,
        };
      }),
    );
  },
};

/**
 * Counts merged PRs that contain a commit co-authored by the user, whoever
 * opened them. Every candidate is confirmed from the PR's own commits, so a PR
 * where several people each wrote their own commits does not count, and neither
 * do co-authors that only a squash merge added. The result can miss PRs but
 * never counts one twice.
 */
export function createCoAuthoredCounter(octokit: Octokit, user: GitHubAccount) {
  const runSearch = createSearchQueue();
  let commits: ReturnType<typeof findPairedCommits> | undefined;
  return (visibility: Visibility) => {
    const authored = listAuthoredPulls(
      octokit,
      runSearch,
      user.login,
      visibility,
    );
    commits ??= findPairedCommits(octokit, runSearch, user);
    return countCoAuthoredPulls(octokit, user, visibility, authored, commits);
  };
}

async function countCoAuthoredPulls(
  octokit: Octokit,
  user: GitHubAccount,
  visibility: Visibility,
  authoredPulls: Promise<Found<Pull>>,
  pairedCommits: Promise<Found<FoundCommit>>,
): Promise<SourceCount> {
  const reader = visibility === "public" ? publicReader : privateReader;
  const [authored, joined] = await Promise.all([
    authoredPulls,
    pairedCommits
      .then(async ({ items, complete }) => {
        const commits = items.filter((item) => item.visibility === visibility);
        const found = await reader.findPulls(
          octokit,
          commits.slice(0, MAX_COMMITS),
        );
        return {
          ...found,
          complete: found.complete && complete && commits.length <= MAX_COMMITS,
        };
      })
      .catch((reason): ReadResult => {
        const error = mapUserError(reason);
        if (error.code === "SESSION_EXPIRED") throw error;
        return { pulls: [], complete: false, error };
      }),
  ]);
  const candidates = new Map(
    [...joined.pulls, ...authored.items].map((pull) => [pull.id, pull]),
  );
  const paired = await reader.findPaired(octokit, user, [
    ...candidates.values(),
  ]);
  const count = new Set(paired.pulls.map(({ id }) => id)).size;
  // Finding nothing while a lookup failed is not a zero.
  const error = paired.error ?? joined.error;
  if (error && !count) throw error;
  return {
    status:
      authored.complete && joined.complete && paired.complete
        ? "complete"
        : "incomplete",
    count,
  };
}
