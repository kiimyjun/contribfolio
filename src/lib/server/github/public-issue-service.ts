import "server-only";
import type { Octokit } from "octokit";
import type { ContributionItem } from "@/lib/github/contributions";
import { REPOSITORY_PATTERN } from "@/lib/github/portfolio";
import { normalizeGitHubUsername } from "@/lib/github/username";
import {
  createErrorResponse,
  GitHubApiError,
  mapGitHubError,
} from "@/lib/server/github/errors";

type GetRepository = Octokit["rest"]["repos"]["get"];
type GetIssue = Octokit["rest"]["issues"]["get"];
type RepositoryLookup = (
  options: NonNullable<Parameters<GetRepository>[0]>,
) => ReturnType<GetRepository>;
type IssueLookup = (
  options: NonNullable<Parameters<GetIssue>[0]>,
) => ReturnType<GetIssue>;

export async function loadPublicIssue(
  repository: string,
  number: number,
  getRepository: RepositoryLookup,
  getIssue: IssueLookup,
): Promise<ContributionItem> {
  if (
    !REPOSITORY_PATTERN.test(repository) ||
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
      throw new GitHubApiError("ISSUE_NOT_FOUND");
    const { data: item } = await getIssue({
      owner,
      repo,
      issue_number: number,
    });
    if (
      item.pull_request ||
      item.number !== number ||
      !["open", "closed"].includes(item.state) ||
      !Number.isFinite(Date.parse(item.created_at)) ||
      !Number.isFinite(Date.parse(item.updated_at))
    )
      throw new GitHubApiError("ISSUE_NOT_FOUND");
    return {
      id: `issue:${repository.toLowerCase()}#${number}`,
      repository: project.full_name,
      repositoryUrl: `https://github.com/${project.full_name}`,
      number,
      title: item.title,
      kind: "issue",
      status: item.state as "open" | "closed",
      merged: false,
      url: `https://github.com/${project.full_name}/issues/${number}`,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      mergedAt: null,
    };
  } catch (error) {
    const failure = mapGitHubError(error);
    throw failure.code === "USER_NOT_FOUND"
      ? new GitHubApiError("ISSUE_NOT_FOUND")
      : failure;
  }
}

export async function createPublicIssueResponse(
  input: string,
  params: URLSearchParams,
  lookup: (
    username: string,
    repository: string,
    number: number,
  ) => Promise<ContributionItem>,
) {
  try {
    const username = normalizeGitHubUsername(input);
    if (!username) throw new GitHubApiError("INVALID_USERNAME");
    if (
      [...params.keys()].some(
        (key) => !["repository", "number"].includes(key),
      ) ||
      params.getAll("repository").length !== 1 ||
      params.getAll("number").length !== 1
    )
      throw new GitHubApiError("INVALID_QUERY");
    const repository = params.get("repository")!.toLowerCase();
    const raw = params.get("number")!;
    if (
      !REPOSITORY_PATTERN.test(repository) ||
      repository.split("/")[0] === username ||
      !/^[1-9]\d*$/.test(raw) ||
      !Number.isSafeInteger(Number(raw))
    )
      throw new GitHubApiError("INVALID_QUERY");
    const issue = await lookup(username, repository, Number(raw));
    return Response.json(
      { issue },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return createErrorResponse(error);
  }
}
