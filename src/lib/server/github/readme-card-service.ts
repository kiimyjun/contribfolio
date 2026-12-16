import "server-only";
import type { ContributionItem } from "@/lib/github/contributions";
import { decodeReadmeConfig } from "@/lib/github/readme-config";
import {
  createReadmeDocument,
  parseContributionId,
  REPOSITORY_PATTERN,
  type PortfolioData,
} from "@/lib/github/portfolio";
import { getReadmeFragments } from "@/lib/github/readme-renderer";
import { normalizeGitHubUsername } from "@/lib/github/username";
import {
  createErrorResponse,
  GitHubApiError,
} from "@/lib/server/github/errors";

export async function createReadmeCardResponse(
  input: string,
  params: URLSearchParams,
  lookup: (username: string) => Promise<PortfolioData>,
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
    let config;
    const part = params.get("part");
    const repository = params.get("repository")?.toLowerCase();
    const entry = params.get("entry")?.toLowerCase();
    try {
      if (
        [...params.keys()].some(
          (key) =>
            !["config", "part", "repository", "entry"].includes(key) ||
            params.getAll(key).length !== 1,
        )
      )
        throw new Error();
      config = decodeReadmeConfig(params.get("config") ?? "");
      const repositories = new Set(
        config.selections.map(
          (item) => parseContributionId(item.id).repository,
        ),
      );
      if (
        [...repositories].some(
          (repository) => repository.split("/")[0] === username,
        )
      )
        throw new Error();
      if (
        part === "repository"
          ? !repository ||
            !REPOSITORY_PATTERN.test(repository) ||
            !repositories.has(repository) ||
            params.has("entry")
          : part === "entry"
            ? !entry ||
              !config.selections.some((item) => item.id === entry) ||
              params.has("repository")
            : true
      )
        throw new Error();
    } catch {
      throw new GitHubApiError("INVALID_QUERY");
    }
    const source = await lookup(username);
    const selectedRepository =
      part === "repository"
        ? repository!
        : parseContributionId(entry!).repository;
    const scopedSelections = config.selections.filter((item) => {
      const parsed = parseContributionId(item.id);
      return (
        parsed.repository === selectedRepository &&
        (part === "repository" || parsed.kind === "pr" || item.id === entry)
      );
    });
    const missingPrs = scopedSelections
      .map((item) => parseContributionId(item.id))
      .filter(
        (item) =>
          item.kind === "pr" &&
          !source.prs.items.some(
            (pr) =>
              pr.id.toLowerCase() === `pr:${item.repository}#${item.number}`,
          ),
      );
    const additionalPrs = await Promise.all(
      missingPrs.map((item) =>
        prLookup(username, item.repository, item.number),
      ),
    );
    const prSource = {
      ...source,
      prs: { ...source.prs, items: [...source.prs.items, ...additionalPrs] },
    };
    try {
      createReadmeDocument(
        prSource,
        scopedSelections.filter(
          (item) => parseContributionId(item.id).kind === "pr",
        ),
        config.heading,
      );
    } catch {
      throw new GitHubApiError("INVALID_QUERY");
    }
    const missing = scopedSelections
      .map((item) => parseContributionId(item.id))
      .filter(
        (item) =>
          item.kind === "issue" &&
          !source.issues.items.some(
            (issue) =>
              issue.id.toLowerCase() ===
              `issue:${item.repository}#${item.number}`,
          ),
      );
    const additional = await Promise.all(
      missing.map((item) => issueLookup(item.repository, item.number)),
    );
    const data = {
      ...prSource,
      issues: {
        ...source.issues,
        items: [...source.issues.items, ...additional],
      },
    };
    let document;
    try {
      document = createReadmeDocument(data, scopedSelections, config.heading);
    } catch {
      throw new GitHubApiError("INVALID_QUERY");
    }
    const fragment = getReadmeFragments(document).find((item) =>
      part === "repository"
        ? item.part === part && item.repository.toLowerCase() === repository
        : item.entry === entry,
    );
    if (!fragment) throw new GitHubApiError("INVALID_QUERY");
    return new Response(fragment.svg, {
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
