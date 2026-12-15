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

export type ProfileErrorCode =
  | "INVALID_USERNAME"
  | "USER_NOT_FOUND"
  | "ORGANIZATION_NOT_SUPPORTED"
  | "GITHUB_RATE_LIMITED"
  | "GITHUB_UNAVAILABLE"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export type ProfileApiResponse =
  | { profile: GitHubProfile }
  | {
      error: {
        code: ProfileErrorCode;
        message: string;
        retryAfterSeconds?: number;
      };
    };
