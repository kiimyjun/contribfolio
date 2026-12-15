import "server-only";
import { unstable_cache } from "next/cache";
import type { ContributionKind } from "@/lib/github/contributions";
import { getGitHubClient } from "@/lib/server/github/client";
import {
  buildContributionSnapshot,
  loadContributionCategory,
} from "@/lib/server/github/contributions-service";
import { getPublicGitHubProfile } from "@/lib/server/github/profile";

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

export async function getPublicPrPortfolio(username: string) {
  await getPublicGitHubProfile(username);
  return { username, prs: await getCachedCategory(username, "pr") };
}
