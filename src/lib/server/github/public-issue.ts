import "server-only";
import { unstable_cache } from "next/cache";
import { getGitHubClient } from "@/lib/server/github/client";
import { loadPublicIssue } from "@/lib/server/github/public-issue-service";
import { loadPublicPullRequest } from "@/lib/server/github/public-pr-service";

export const getPublicIssue = unstable_cache(
  (repository: string, number: number) =>
    loadPublicIssue(
      repository,
      number,
      (options) => getGitHubClient().rest.repos.get(options),
      (options) => getGitHubClient().rest.issues.get(options),
    ),
  ["github-public-portfolio-issue-v1"],
  { revalidate: 300 },
);

export const getPublicPullRequest = unstable_cache(
  (username: string, repository: string, number: number) =>
    loadPublicPullRequest(
      username,
      repository,
      number,
      (options) => getGitHubClient().rest.repos.get(options),
      (options) => getGitHubClient().rest.pulls.get(options),
    ),
  ["github-public-portfolio-pr-v1"],
  { revalidate: 300 },
);
