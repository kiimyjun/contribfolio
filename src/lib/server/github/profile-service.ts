import "server-only";
import type { Octokit } from "octokit";
import type { GitHubProfile } from "@/lib/github/profile";
import { normalizeGitHubUsername } from "@/lib/github/username";
import {
  createErrorResponse,
  GitHubApiError,
  mapGitHubError,
} from "@/lib/server/github/errors";

type GetUserEndpoint = Octokit["rest"]["users"]["getByUsername"];
type GetUser = (
  options: NonNullable<Parameters<GetUserEndpoint>[0]>,
) => ReturnType<GetUserEndpoint>;
type ProfileLookup = (username: string) => Promise<GitHubProfile>;

export async function loadPublicProfile(
  input: string,
  getUser: GetUser,
): Promise<GitHubProfile> {
  const username = normalizeGitHubUsername(input);
  if (!username) throw new GitHubApiError("INVALID_USERNAME");

  try {
    const { data } = await getUser({
      username,
      headers: { "X-GitHub-Api-Version": "2026-03-10" },
    });

    if (data.user_view_type && data.user_view_type !== "public") {
      throw new GitHubApiError("USER_NOT_FOUND");
    }

    if (data.type !== "User") {
      throw new GitHubApiError("ORGANIZATION_NOT_SUPPORTED");
    }

    return {
      username: data.login,
      name: data.name,
      avatarUrl: `https://avatars.githubusercontent.com/u/${data.id}?v=4&s=192`,
      profileUrl: `https://github.com/${encodeURIComponent(data.login)}`,
      bio: data.bio,
      company: data.company,
      location: data.location,
      publicRepos: data.public_repos,
      createdAt: data.created_at,
      fetchedAt: new Date().toISOString(),
    };
  } catch (error) {
    throw mapGitHubError(error);
  }
}

export async function createProfileResponse(
  input: string,
  lookup: ProfileLookup,
): Promise<Response> {
  try {
    const username = normalizeGitHubUsername(input);
    if (!username) throw new GitHubApiError("INVALID_USERNAME");
    const profile = await lookup(username);
    return Response.json(
      { profile },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return createErrorResponse(error);
  }
}
