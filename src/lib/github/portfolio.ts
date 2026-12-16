import type { ApiFailureResponse } from "@/lib/github/api-error";
import type {
  ContributionCategory,
  ContributionItem,
} from "@/lib/github/contributions";
import { normalizeGitHubUsername } from "@/lib/github/username";

export const PORTFOLIO_SELECTION_LIMIT = 6;
export const PORTFOLIO_ISSUE_LIMIT = 6;
export const PORTFOLIO_TITLE_LIMIT = 120;
export const PORTFOLIO_DESCRIPTION_LIMIT = 140;
export const REPOSITORY_PATTERN =
  /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/[a-z\d_.-]{1,100}$/i;

export type PortfolioData = {
  username: string;
  prs: ContributionCategory;
  issues: ContributionCategory;
};
export type PortfolioApiResponse =
  { portfolio: PortfolioData } | ApiFailureResponse;
export type PortfolioSelection = {
  id: string;
  title: string;
  description: string;
};
export type ReadmeEntry = {
  id: string;
  repository: string;
  number: number;
  kind: ContributionItem["kind"];
  url: string;
  title: string;
  description: string;
  status: ContributionItem["status"];
  merged: boolean | null;
  createdAt: string;
};
export type ReadmeGroup = {
  repository: string;
  name: string;
  url: string;
  prs: ReadmeEntry[];
  issues: ReadmeEntry[];
};
export type ReadmeDocument = {
  username: string;
  heading: string;
  fetchedAt: string;
  partial: boolean;
  entries: ReadmeEntry[];
  groups: ReadmeGroup[];
};

export function singleLine(value: string, limit: number) {
  const normalized = Array.from(value)
    .map((char) => {
      const point = char.codePointAt(0)!;
      if (point >= 0xd800 && point <= 0xdfff) return "�";
      return point >= 32 && !(point >= 127 && point <= 159) ? char : " ";
    })
    .join("")
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(normalized).slice(0, limit).join("");
}

export function repositoryName(repository: string) {
  return repository.split("/")[1];
}

export function parseContributionId(id: string) {
  const match = /^(pr|issue):([^#]+)#([1-9]\d*)$/.exec(id);
  if (
    !match ||
    !REPOSITORY_PATTERN.test(match[2]) ||
    !Number.isSafeInteger(Number(match[3]))
  )
    throw new Error("Invalid contribution ID");
  return {
    kind: match[1] as "pr" | "issue",
    repository: match[2].toLowerCase(),
    number: Number(match[3]),
  };
}

export function createReadmeDocument(
  data: PortfolioData,
  selections: PortfolioSelection[],
  heading: string,
): ReadmeDocument {
  const username = normalizeGitHubUsername(data.username);
  if (
    !username ||
    data.prs.coverage.status === "unavailable" ||
    !data.prs.coverage.fetchedAt ||
    !Number.isFinite(Date.parse(data.prs.coverage.fetchedAt))
  )
    throw new Error("Portfolio source unavailable");
  const ids = selections.map((item) => parseContributionId(item.id));
  const prs = ids.filter((item) => item.kind === "pr");
  if (
    prs.length === 0 ||
    prs.length > PORTFOLIO_SELECTION_LIMIT ||
    ids.length - prs.length > PORTFOLIO_ISSUE_LIMIT ||
    new Set(selections.map((item) => item.id.toLowerCase())).size !==
      selections.length
  )
    throw new Error("Invalid selection");
  const repositories = new Set(prs.map((item) => item.repository));
  if (
    ids.some(
      (item) => item.kind === "issue" && !repositories.has(item.repository),
    )
  )
    throw new Error("Issue requires a selected PR in the same repository");
  const source = [...data.prs.items, ...data.issues.items];
  const entries = selections.map((selection, index) => {
    const parsed = ids[index];
    const item = source.find(
      (item) => item.id.toLowerCase() === selection.id.toLowerCase(),
    );
    if (
      !item ||
      item.kind !== parsed.kind ||
      item.repository.toLowerCase() !== parsed.repository ||
      item.number !== parsed.number ||
      !Number.isFinite(Date.parse(item.createdAt))
    )
      throw new Error("Contribution is not available in the public source");
    return {
      id: item.id.toLowerCase(),
      repository: item.repository,
      number: item.number,
      kind: item.kind,
      url: `https://github.com/${item.repository}/${item.kind === "pr" ? "pull" : "issues"}/${item.number}`,
      title:
        singleLine(selection.title, PORTFOLIO_TITLE_LIMIT) ||
        singleLine(item.title, PORTFOLIO_TITLE_LIMIT),
      description: singleLine(
        selection.description,
        PORTFOLIO_DESCRIPTION_LIMIT,
      ),
      status: item.status,
      merged: item.kind === "issue" ? false : item.merged,
      createdAt: item.createdAt,
    };
  });
  const groups = new Map<string, ReadmeGroup>();
  for (const item of entries.filter((item) => item.kind === "pr")) {
    const key = item.repository.toLowerCase();
    if (!groups.has(key))
      groups.set(key, {
        repository: item.repository,
        name: repositoryName(item.repository),
        url: `https://github.com/${item.repository}`,
        prs: [],
        issues: [],
      });
  }
  for (const item of entries)
    groups
      .get(item.repository.toLowerCase())!
      [item.kind === "pr" ? "prs" : "issues"].push(item);
  return {
    username,
    heading: singleLine(heading, 48) || "Open Source Contributions",
    fetchedAt: data.prs.coverage.fetchedAt,
    partial:
      data.prs.coverage.status === "partial" ||
      (entries.some((item) => item.kind === "issue") &&
        data.issues.coverage.status !== "complete"),
    entries,
    groups: [...groups.values()],
  };
}

export function getDefaultSelections(
  data: PortfolioData,
): PortfolioSelection[] {
  const merged = data.prs.items.filter(
    (item) => item.kind === "pr" && item.merged === true,
  );
  return (
    merged.length ? merged : data.prs.items.filter((item) => item.kind === "pr")
  )
    .slice(0, 3)
    .map(selectionFor);
}

export function selectionFor(item: ContributionItem): PortfolioSelection {
  return {
    id: item.id,
    title: singleLine(item.title, PORTFOLIO_TITLE_LIMIT),
    description: "",
  };
}

export function parsePublicIssueUrl(value: string) {
  const url = new URL(value.trim());
  const match = /^\/([^/]+\/[^/]+)\/issues\/([1-9]\d*)\/?$/.exec(url.pathname);
  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.username ||
    url.password ||
    url.port ||
    !match ||
    !REPOSITORY_PATTERN.test(match[1]) ||
    !Number.isSafeInteger(Number(match[2]))
  )
    throw new Error("Invalid public issue URL");
  return { repository: match[1].toLowerCase(), number: Number(match[2]) };
}

export function pruneIssueSelections(selections: PortfolioSelection[]) {
  const repositories = new Set(
    selections
      .filter((item) => parseContributionId(item.id).kind === "pr")
      .map((item) => parseContributionId(item.id).repository),
  );
  return selections.filter((item) => {
    const parsed = parseContributionId(item.id);
    return parsed.kind === "pr" || repositories.has(parsed.repository);
  });
}

export function readmeFilename(username: string) {
  const normalized = normalizeGitHubUsername(username);
  if (!normalized) throw new Error("Invalid username");
  return `contribfolio-${normalized}.svg`;
}
