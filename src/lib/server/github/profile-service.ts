import "server-only";
import type { Octokit } from "octokit";
import type { GitHubProfile, ProfileErrorCode } from "@/lib/github/profile";
import {
  GITHUB_USERNAME_ERROR,
  normalizeGitHubUsername,
} from "@/lib/github/username";

const errors = {
  INVALID_USERNAME: {
    status: 400,
    message: GITHUB_USERNAME_ERROR,
  },
  USER_NOT_FOUND: {
    status: 404,
    message: "공개 프로필을 찾을 수 없어요. 사용자명을 다시 확인해주세요.",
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
      "현재 프로필 조회 서비스를 이용할 수 없어요. 잠시 후 다시 시도해주세요.",
  },
  INTERNAL_ERROR: {
    status: 500,
    message: "프로필을 불러오지 못했어요. 잠시 후 다시 시도해주세요.",
  },
} satisfies Record<ProfileErrorCode, { status: number; message: string }>;

export class GitHubProfileError extends Error {
  readonly code: ProfileErrorCode;
  readonly status: number;
  readonly retryAfterSeconds?: number;

  constructor(code: ProfileErrorCode, retryAfterSeconds?: number) {
    super(errors[code].message);
    this.name = "GitHubProfileError";
    this.code = code;
    this.status = errors[code].status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

type GetUserEndpoint = Octokit["rest"]["users"]["getByUsername"];
type GetUser = (
  options: NonNullable<Parameters<GetUserEndpoint>[0]>,
) => ReturnType<GetUserEndpoint>;
type ProfileLookup = (username: string) => Promise<GitHubProfile>;

function mapGitHubError(error: unknown): GitHubProfileError {
  if (error instanceof GitHubProfileError) return error;

  const failure = error as {
    status?: number;
    message?: string;
    response?: { headers?: Record<string, string | number | undefined> };
  } | null;
  const headers = failure?.response?.headers ?? {};

  if (failure?.status === 404) {
    return new GitHubProfileError("USER_NOT_FOUND");
  }

  if (
    failure?.status === 429 ||
    (failure?.status === 403 &&
      (String(headers["x-ratelimit-remaining"]) === "0" ||
        headers["retry-after"] !== undefined ||
        /rate limit|abuse detection/i.test(String(failure.message ?? ""))))
  ) {
    const retry = Number(headers["retry-after"]);
    const reset = Number(headers["x-ratelimit-reset"]);
    const resetDelay = Math.ceil(reset - Date.now() / 1000);
    const delay =
      retry > 0 ? Math.ceil(retry) : resetDelay > 0 ? resetDelay : 60;

    return new GitHubProfileError(
      "GITHUB_RATE_LIMITED",
      Number.isSafeInteger(delay) ? delay : 60,
    );
  }

  if (failure?.status === 401 || failure?.status === 403) {
    return new GitHubProfileError("SERVICE_UNAVAILABLE");
  }

  return new GitHubProfileError("GITHUB_UNAVAILABLE");
}

export async function loadPublicProfile(
  input: string,
  getUser: GetUser,
): Promise<GitHubProfile> {
  const username = normalizeGitHubUsername(input);
  if (!username) throw new GitHubProfileError("INVALID_USERNAME");

  try {
    const { data } = await getUser({
      username,
      headers: { "X-GitHub-Api-Version": "2026-03-10" },
    });

    if (data.user_view_type && data.user_view_type !== "public") {
      throw new GitHubProfileError("USER_NOT_FOUND");
    }

    if (data.type !== "User") {
      throw new GitHubProfileError("ORGANIZATION_NOT_SUPPORTED");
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
  const headers = new Headers({ "Cache-Control": "no-store" });

  try {
    const username = normalizeGitHubUsername(input);
    if (!username) throw new GitHubProfileError("INVALID_USERNAME");

    const profile = await lookup(username);
    return Response.json({ profile }, { headers });
  } catch (error) {
    const failure =
      error instanceof GitHubProfileError
        ? error
        : new GitHubProfileError("INTERNAL_ERROR");

    if (failure.retryAfterSeconds !== undefined) {
      headers.set("Retry-After", String(failure.retryAfterSeconds));
    }

    return Response.json(
      {
        error: {
          code: failure.code,
          message: failure.message,
          ...(failure.retryAfterSeconds !== undefined && {
            retryAfterSeconds: failure.retryAfterSeconds,
          }),
        },
      },
      { status: failure.status, headers },
    );
  }
}
