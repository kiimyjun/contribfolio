import type { ApiFailureResponse } from "@/lib/github/api-error";

export type GitHubProfile = {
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

export type ProfileApiResponse =
  { profile: GitHubProfile } | ApiFailureResponse;
