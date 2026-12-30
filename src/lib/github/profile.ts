import type { ApiFailureResponse } from "@/lib/github/api-error";

export type GitHubProfile = {
  id: number;
  username: string;
  name: string | null;
  avatarUrl: string;
  profileUrl: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  publicRepos: number;
  createdAt: string;
  fetchedAt: string;
};

export function avatarUrl(id: number) {
  return `https://avatars.githubusercontent.com/u/${id}?v=4&s=192`;
}

export type ProfileApiResponse =
  { profile: GitHubProfile } | ApiFailureResponse;
