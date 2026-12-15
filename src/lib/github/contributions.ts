import type {
  ApiFailureResponse,
  PublicApiError,
} from "@/lib/github/api-error";

export const CONTRIBUTION_LIMIT = 200;
export const CONTRIBUTION_PAGE_SIZE = 20;

export type ContributionKind = "pr" | "issue";
export type ContributionFilter = "all" | "pr" | "merged" | "issue";

export type ContributionItem = {
  id: string;
  repository: string;
  repositoryUrl: string;
  number: number;
  title: string;
  kind: ContributionKind;
  status: "open" | "closed" | "merged";
  merged: boolean | null;
  url: string;
  createdAt: string;
  updatedAt: string;
  mergedAt: string | null;
};

export type ContributionCoverage = {
  status: "complete" | "partial" | "unavailable";
  matchedCount: number | null;
  collectedCount: number;
  limit: number;
  incompleteResults: boolean;
  omittedCount: number;
  fetchedAt: string | null;
  error?: PublicApiError;
};

export type ContributionCategory = {
  items: ContributionItem[];
  coverage: ContributionCoverage;
};

export type ContributionSnapshot = {
  username: string;
  prs: ContributionCategory;
  issues: ContributionCategory;
};

export type ContributionCounts = {
  prs: number | null;
  mergedPrs: number | null;
  issues: number | null;
};

export type ProjectContributions = ContributionCounts & {
  repository: string;
  url: string;
};

export type ContributionQuery = {
  page: number;
  kind: ContributionFilter;
  repository: string | null;
};

export type ContributionsData = {
  username: string;
  summary: ContributionCounts;
  projects: ProjectContributions[];
  coverage: { prs: ContributionCoverage; issues: ContributionCoverage };
  unknownMergedCount: number;
  items: ContributionItem[];
  filters: ContributionQuery;
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
};

export type ContributionsApiResponse =
  { contributions: ContributionsData } | ApiFailureResponse;
