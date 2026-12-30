import "server-only";
import type { GitHubErrorCode, PublicApiError } from "@/lib/github/api-error";
import { GITHUB_USERNAME_ERROR } from "@/lib/github/username";

const errors = {
  INVALID_USERNAME: { status: 400, message: GITHUB_USERNAME_ERROR },
  INVALID_QUERY: {
    status: 400,
    message:
      "조회 조건이나 페이지가 올바르지 않아요. 조건을 확인하고 다시 조회해주세요.",
  },
  USER_NOT_FOUND: {
    status: 404,
    message: "공개 프로필을 찾을 수 없어요. 사용자명을 다시 확인해주세요.",
  },
  ISSUE_NOT_FOUND: {
    status: 404,
    message:
      "공개 Issue를 찾을 수 없어요. 같은 저장소의 Issue 주소를 확인해주세요.",
  },
  CONTRIBUTION_NOT_FOUND: {
    status: 404,
    message:
      "공개 기여를 찾을 수 없어요. 선택한 PR의 공개 여부와 작성자를 확인해주세요.",
  },
  ORGANIZATION_NOT_SUPPORTED: {
    status: 422,
    message:
      "조직 계정은 지원하지 않아요. 개인 GitHub 사용자명을 입력해주세요.",
  },
  GITHUB_RATE_LIMITED: {
    status: 429,
    message: "GitHub 조회 한도에 도달했어요. 잠시 후 다시 시도해주세요.",
  },
  GITHUB_UNAVAILABLE: {
    status: 502,
    message: "GitHub에 연결하지 못했어요. 잠시 후 다시 시도해주세요.",
  },
  SERVICE_UNAVAILABLE: {
    status: 503,
    message:
      "현재 GitHub 조회 서비스를 이용할 수 없어요. 잠시 후 다시 시도해주세요.",
  },
  INTERNAL_ERROR: {
    status: 500,
    message: "데이터를 불러오지 못했어요. 잠시 후 다시 시도해주세요.",
  },
  UNAUTHENTICATED: {
    status: 401,
    message: "GitHub 로그인이 필요해요.",
  },
  SESSION_EXPIRED: {
    status: 401,
    message: "로그인이 만료됐어요. 다시 로그인해주세요.",
  },
  TOO_MANY_REQUESTS: {
    status: 429,
    message: "조회가 너무 잦아요.",
  },
  CROSS_SITE_REQUEST: {
    status: 403,
    message: "이 사이트에서 보낸 요청만 처리할 수 있어요.",
  },
  LOGIN_UNAVAILABLE: {
    status: 503,
    message: "GitHub 로그인이 설정되지 않았어요.",
  },
} satisfies Record<GitHubErrorCode, { status: number; message: string }>;

export class GitHubApiError extends Error {
  readonly code: GitHubErrorCode;
  readonly status: number;
  readonly retryAfterSeconds?: number;

  constructor(code: GitHubErrorCode, retryAfterSeconds?: number) {
    super(errors[code].message);
    this.name = "GitHubApiError";
    this.code = code;
    this.status = errors[code].status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function mapGitHubError(error: unknown): GitHubApiError {
  if (error instanceof GitHubApiError) return error;

  const failure = error as {
    status?: number;
    message?: string;
    response?: { headers?: Record<string, string | number | undefined> };
  } | null;
  const headers = failure?.response?.headers ?? {};

  if (failure?.status === 404) return new GitHubApiError("USER_NOT_FOUND");

  if (
    failure?.status === 429 ||
    (failure?.status === 403 &&
      (String(headers["x-ratelimit-remaining"]) === "0" ||
        headers["retry-after"] !== undefined ||
        /rate limit|abuse detection/i.test(String(failure.message ?? ""))))
  ) {
    const retry = Number(headers["retry-after"]);
    const resetDelay = Math.ceil(
      Number(headers["x-ratelimit-reset"]) - Date.now() / 1000,
    );
    const delay =
      retry > 0 ? Math.ceil(retry) : resetDelay > 0 ? resetDelay : 60;
    return new GitHubApiError(
      "GITHUB_RATE_LIMITED",
      Number.isSafeInteger(delay) ? delay : 60,
    );
  }

  if (failure?.status === 401 || failure?.status === 403) {
    return new GitHubApiError("SERVICE_UNAVAILABLE");
  }

  return new GitHubApiError("GITHUB_UNAVAILABLE");
}

/** For calls with a user's own token, where 401 means the login has ended. */
export function mapUserError(error: unknown) {
  return (error as { status?: number } | null)?.status === 401 &&
    !(error instanceof GitHubApiError)
    ? new GitHubApiError("SESSION_EXPIRED")
    : mapGitHubError(error);
}

export function publicError(error: GitHubApiError): PublicApiError {
  return {
    code: error.code,
    message: error.message,
    ...(error.retryAfterSeconds !== undefined && {
      retryAfterSeconds: error.retryAfterSeconds,
    }),
  };
}

export function createErrorResponse(error: unknown): Response {
  const failure =
    error instanceof GitHubApiError
      ? error
      : new GitHubApiError("INTERNAL_ERROR");
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (failure.retryAfterSeconds !== undefined) {
    headers.set("Retry-After", String(failure.retryAfterSeconds));
  }
  return Response.json(
    { error: publicError(failure) },
    { status: failure.status, headers },
  );
}
