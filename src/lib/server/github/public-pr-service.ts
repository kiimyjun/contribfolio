import "server-only";
import type { Octokit } from "octokit";
import type { ContributionItem } from "@/lib/github/contributions";
import { REPOSITORY_PATTERN } from "@/lib/github/portfolio";
import { normalizeGitHubUsername } from "@/lib/github/username";
import { GitHubApiError, mapGitHubError } from "@/lib/server/github/errors";

type GetRepository = Octokit["rest"]["repos"]["get"];
type GetPull = Octokit["rest"]["pulls"]["get"];
export async function loadPublicPullRequest(
  username: string,
  repository: string,
  number: number,
  getRepository: (
    options: NonNullable<Parameters<GetRepository>[0]>,
  ) => ReturnType<GetRepository>,
  getPull: (
    options: NonNullable<Parameters<GetPull>[0]>,
  ) => ReturnType<GetPull>,
): Promise<ContributionItem> {
  const user = normalizeGitHubUsername(username);
  if (
    !user ||
    !REPOSITORY_PATTERN.test(repository) ||
    repository.split("/")[0].toLowerCase() === user ||
    !Number.isSafeInteger(number) ||
    number < 1
  )
    throw new GitHubApiError("INVALID_QUERY");
  const [owner, repo] = repository.split("/");
  try {
    const { data: project } = await getRepository({ owner, repo });
    if (
      project.private !== false ||
      (project.visibility && project.visibility !== "public") ||
      project.full_name.toLowerCase() !== repository.toLowerCase()
    )
      throw new GitHubApiError("CONTRIBUTION_NOT_FOUND");
    const { data: item } = await getPull({ owner, repo, pull_number: number });
    if (
      item.user?.login.toLowerCase() !== user ||
      item.number !== number ||
      !["open", "closed"].includes(item.state) ||
      !Number.isFinite(Date.parse(item.created_at)) ||
      !Number.isFinite(Date.parse(item.updated_at)) ||
      item.base.repo.private !== false ||
      item.base.repo.full_name.toLowerCase() !== repository.toLowerCase()
    )
      throw new GitHubApiError("CONTRIBUTION_NOT_FOUND");
    const merged =
      typeof item.merged_at === "string" &&
      Number.isFinite(Date.parse(item.merged_at))
        ? true
        : item.merged_at === null || item.state === "open"
          ? false
          : null;
    return {
      id: `pr:${repository.toLowerCase()}#${number}`,
      repository: project.full_name,
      repositoryUrl: `https://github.com/${project.full_name}`,
      number,
      title: item.title,
      kind: "pr",
      status: merged === true ? "merged" : (item.state as "open" | "closed"),
      merged,
      url: `https://github.com/${project.full_name}/pull/${number}`,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      mergedAt: merged === true ? item.merged_at : null,
    };
  } catch (error) {
    const failure = mapGitHubError(error);
    throw failure.code === "USER_NOT_FOUND"
      ? new GitHubApiError("CONTRIBUTION_NOT_FOUND")
      : failure;
  }
}
