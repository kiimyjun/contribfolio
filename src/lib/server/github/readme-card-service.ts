import "server-only";
import type {
  ContributionCategory,
  ContributionItem,
} from "@/lib/github/contributions";
import { decodeReadmeConfig } from "@/lib/github/readme-config";
import {
  createReadmeDocument,
  parseContributionId,
  pruneIssueSelections,
  REPOSITORY_PATTERN,
  type PortfolioData,
  type PortfolioSelection,
  type ReadmeDocument,
} from "@/lib/github/portfolio";
import {
  getReadmeFragments,
  getRepositoryCards,
  renderReadmeSvg,
} from "@/lib/github/readme-renderer";
import { normalizeGitHubUsername } from "@/lib/github/username";
import {
  createErrorResponse,
  GitHubApiError,
} from "@/lib/server/github/errors";

const PARTS = ["overview", "grouped", "repository", "entry"] as const;
type CardPart = (typeof PARTS)[number];

function parseCardQuery(username: string, params: URLSearchParams) {
  if (
    [...params.keys()].some(
      (key) =>
        !["config", "part", "repository", "entry"].includes(key) ||
        params.getAll(key).length !== 1,
    )
  )
    throw new Error("Unexpected card parameter");
  const part = PARTS.find((item) => item === params.get("part"));
  const repository = params.get("repository")?.toLowerCase();
  const entry = params.get("entry")?.toLowerCase();
  const config = decodeReadmeConfig(params.get("config") ?? "");
  const repositories = new Set(
    config.selections.map((item) => parseContributionId(item.id).repository),
  );
  if (
    [...repositories].some(
      (repository) => repository.split("/")[0] === username,
    )
  )
    throw new Error("Own repositories are not contributions");
  const needsRepository = part === "grouped" || part === "repository";
  if (
    !part ||
    needsRepository !== params.has("repository") ||
    (part === "entry") !== params.has("entry") ||
    (needsRepository &&
      (!REPOSITORY_PATTERN.test(repository!) ||
        !repositories.has(repository!))) ||
    (part === "entry" && !config.selections.some((item) => item.id === entry))
  )
    throw new Error("Invalid card target");
  return { part, repository, entry, config };
}

function renderCard(
  document: ReadmeDocument,
  part: CardPart,
  entry: string | undefined,
) {
  switch (part) {
    case "overview":
      return renderReadmeSvg(document);
    case "grouped":
      return getRepositoryCards(document)[0]?.svg;
    case "repository":
      return getReadmeFragments(document).find((item) => item.part === part)
        ?.svg;
    case "entry":
      return getReadmeFragments(document).find((item) => item.entry === entry)
        ?.svg;
  }
}

type ScopedItem = PortfolioSelection & ReturnType<typeof parseContributionId>;

/**
 * Adds the selected items that the collected history does not include. A card
 * with several items leaves out those that are gone or no longer public.
 */
async function withMissing(
  category: ContributionCategory,
  selected: ScopedItem[],
  lookup: (item: ScopedItem) => Promise<ContributionItem>,
  skipUnavailable: boolean,
) {
  const collected = new Set(
    category.items.map((item) => item.id.toLowerCase()),
  );
  const additional = await Promise.all(
    selected
      .filter((item) => !collected.has(item.id))
      .map(async (item) => {
        try {
          return [await lookup(item)];
        } catch (error) {
          if (
            skipUnavailable &&
            error instanceof GitHubApiError &&
            (error.code === "CONTRIBUTION_NOT_FOUND" ||
              error.code === "ISSUE_NOT_FOUND")
          )
            return [];
          throw error;
        }
      }),
  );
  return { ...category, items: [...category.items, ...additional.flat()] };
}

export async function createReadmeCardResponse(
  input: string,
  params: URLSearchParams,
  lookup: (
    username: string,
    options: { issues: boolean },
  ) => Promise<PortfolioData>,
  issueLookup: (
    repository: string,
    number: number,
  ) => Promise<ContributionItem>,
  prLookup: (
    username: string,
    repository: string,
    number: number,
  ) => Promise<ContributionItem>,
) {
  try {
    const username = normalizeGitHubUsername(input);
    if (!username) throw new GitHubApiError("INVALID_USERNAME");
    let query;
    try {
      query = parseCardQuery(username, params);
    } catch {
      throw new GitHubApiError("INVALID_QUERY");
    }
    const { part, entry, config } = query;
    const repository =
      part === "entry"
        ? parseContributionId(entry!).repository
        : query.repository;
    const scoped = config.selections
      .map((item) => ({ ...item, ...parseContributionId(item.id) }))
      .filter(
        (item) =>
          part === "overview" ||
          (item.repository === repository &&
            (part !== "entry" || item.kind === "pr" || item.id === entry)),
      );
    const source = await lookup(username, {
      issues: scoped.some((item) => item.kind === "issue"),
    });
    const several = part === "overview" || part === "grouped";
    const prs = await withMissing(
      source.prs,
      scoped.filter((item) => item.kind === "pr"),
      (item) => prLookup(username, item.repository, item.number),
      several,
    );
    // Issues are looked up only next to a PR that was just confirmed.
    const confirmed = new Set(prs.items.map((item) => item.id.toLowerCase()));
    const candidates = pruneIssueSelections(
      scoped.filter((item) => item.kind === "issue" || confirmed.has(item.id)),
    );
    if (!candidates.length) throw new GitHubApiError("CONTRIBUTION_NOT_FOUND");
    const issues = await withMissing(
      source.issues,
      candidates.filter((item) => item.kind === "issue"),
      (item) => issueLookup(item.repository, item.number),
      several,
    );
    const available = new Set(
      [...prs.items, ...issues.items].map((item) => item.id.toLowerCase()),
    );
    let document;
    try {
      document = createReadmeDocument(
        { ...source, prs, issues },
        candidates.filter((item) => available.has(item.id)),
        config.heading,
      );
    } catch {
      throw new GitHubApiError("INVALID_QUERY");
    }
    const svg = renderCard(document, part, entry);
    if (!svg) throw new GitHubApiError("INVALID_QUERY");
    return new Response(svg, {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Content-Disposition": "inline",
        "Cache-Control": "public, max-age=300, s-maxage=300",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    return createErrorResponse(error);
  }
}
