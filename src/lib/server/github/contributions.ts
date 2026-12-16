import "server-only";
import { unstable_cache } from "next/cache";
import type { ContributionKind } from "@/lib/github/contributions";
import { getGitHubClient } from "@/lib/server/github/client";
import {
  buildContributionSnapshot,
  loadContributionCategory,
} from "@/lib/server/github/contributions-service";
import { getPublicGitHubProfile } from "@/lib/server/github/profile";
import { GitHubApiError } from "@/lib/server/github/errors";

const getCachedCategory = unstable_cache(
  async (username: string, kind: ContributionKind) =>
    loadContributionCategory(username, kind, (options) =>
      getGitHubClient().rest.search.issuesAndPullRequests(options),
    ),
  ["github-external-contributions-v1"],
  { revalidate: 300 },
);

export async function getContributionSnapshot(username: string) {
  await getPublicGitHubProfile(username);
  const [prs, issues] = await Promise.allSettled([
    getCachedCategory(username, "pr"),
    getCachedCategory(username, "issue"),
  ]);
  return buildContributionSnapshot(username, prs, issues);
}

export async function getPublicPortfolio(username: string) {
  const snapshot = await getContributionSnapshot(username);
  if (snapshot.prs.coverage.status === "unavailable") {
    const error = snapshot.prs.coverage.error!;
    throw new GitHubApiError(error.code, error.retryAfterSeconds);
  }
  return snapshot;
}
