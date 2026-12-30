export type GitHubErrorCode =
  | "INVALID_USERNAME"
  | "INVALID_QUERY"
  | "USER_NOT_FOUND"
  | "ISSUE_NOT_FOUND"
  | "CONTRIBUTION_NOT_FOUND"
  | "ORGANIZATION_NOT_SUPPORTED"
  | "GITHUB_RATE_LIMITED"
  | "GITHUB_UNAVAILABLE"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR"
  | "UNAUTHENTICATED"
  | "SESSION_EXPIRED"
  | "TOO_MANY_REQUESTS"
  | "CROSS_SITE_REQUEST"
  | "LOGIN_UNAVAILABLE";

export type PublicApiError = {
  code: GitHubErrorCode;
  message: string;
  retryAfterSeconds?: number;
};

export type ApiFailureResponse = { error: PublicApiError };
