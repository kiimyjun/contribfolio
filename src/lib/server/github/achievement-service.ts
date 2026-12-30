import "server-only";
import type { Octokit } from "octokit";
import {
  ACHIEVEMENTS,
  type AchievementId,
} from "@/lib/achievements/definitions";
import { achievementProgress } from "@/lib/achievements/progress";
import type {
  AchievementResult,
  AchievementsData,
  SourceCount,
} from "@/lib/achievements/types";
import type { AuthConfig } from "@/lib/server/auth/config";
import {
  privateErrorResponse,
  privateHeaders,
} from "@/lib/server/auth/responses";
import { openSession, type Session } from "@/lib/server/auth/session";
import { createUserClient } from "@/lib/server/auth/user-client";
import { GitHubApiError, mapGitHubError } from "@/lib/server/github/errors";

const headers = { "X-GitHub-Api-Version": "2026-03-10" };

type Unavailable = Extract<SourceCount, { status: "unavailable" }>;
type PrivateAccess =
  { status: "available"; selectedOnly: boolean } | Unavailable;
type Counter = (
  octokit: Octokit,
  login: string,
  privateAccess: PrivateAccess,
) => Promise<AchievementResult["sources"]>;

/** 401 means the token expired or the user revoked the app's authorization. */
function mapUserError(error: unknown) {
  return (error as { status?: number } | null)?.status === 401
    ? new GitHubApiError("SESSION_EXPIRED")
    : mapGitHubError(error);
}

function unavailable(error: GitHubApiError): Unavailable {
  if (error.code === "SESSION_EXPIRED") throw error;
  return {
    status: "unavailable",
    reason:
      error.code === "GITHUB_RATE_LIMITED"
        ? "rate_limited"
        : error.code === "SERVICE_UNAVAILABLE"
          ? "not_permitted"
          : "failed",
  };
}

/**
 * GitHub's search silently leaves out repositories the app cannot see, so a
 * count of zero says nothing until we know where the app is installed.
 */
async function loadPrivateAccess(octokit: Octokit): Promise<PrivateAccess> {
  try {
    const { data } =
      await octokit.rest.apps.listInstallationsForAuthenticatedUser({
        per_page: 100,
        headers,
      });
    const active = data.installations.filter((item) => !item.suspended_at);
    const readable = active.filter((item) => item.permissions.pull_requests);
    if (!readable.length)
      return {
        status: "unavailable",
        reason: active.length ? "not_permitted" : "not_installed",
      };
    return {
      status: "available",
      selectedOnly: readable.some(
        (item) => item.repository_selection === "selected",
      ),
    };
  } catch (error) {
    return unavailable(mapUserError(error));
  }
}

/** Uses only the total, so nothing about the matching PRs is kept. */
async function countMergedPullRequests(
  octokit: Octokit,
  login: string,
  visibility: "public" | "private",
): Promise<SourceCount> {
  const { data, headers: received } =
    await octokit.rest.search.issuesAndPullRequests({
      q: `author:${login} is:pr is:merged is:${visibility}`,
      per_page: 1,
      headers,
    });
  if (!Number.isSafeInteger(data.total_count) || data.total_count < 0)
    throw new GitHubApiError("GITHUB_UNAVAILABLE");
  // Organizations that require SSO are skipped until the user signs in there.
  const skipped = String(received["x-github-sso"] ?? "").startsWith(
    "partial-results",
  );
  return {
    status: data.incomplete_results || skipped ? "incomplete" : "complete",
    count: data.total_count,
  };
}

const countPullShark: Counter = async (octokit, login, privateAccess) => {
  const [publicPrs, privatePrs] = await Promise.allSettled([
    countMergedPullRequests(octokit, login, "public"),
    privateAccess.status === "available"
      ? countMergedPullRequests(octokit, login, "private")
      : privateAccess,
  ]);
  const read = (result: PromiseSettledResult<SourceCount>) =>
    result.status === "fulfilled"
      ? result.value
      : unavailable(mapUserError(result.reason));
  const sources = { public: read(publicPrs), private: read(privatePrs) };
  if (
    publicPrs.status === "rejected" &&
    sources.private.status === "unavailable"
  )
    throw mapUserError(publicPrs.reason);
  return sources;
};

const counters: Record<AchievementId, Counter> = {
  "pull-shark": countPullShark,
};

export async function loadAchievements(
  session: Pick<Session, "userId">,
  octokit: Octokit,
): Promise<AchievementsData> {
  const [user, privateAccess] = await Promise.all([
    octokit.rest.users.getAuthenticated({ headers }).then(
      ({ data }) => data,
      (error) => {
        throw mapUserError(error);
      },
    ),
    loadPrivateAccess(octokit),
  ]);
  if (user.id !== session.userId) throw new GitHubApiError("SESSION_EXPIRED");

  const achievements = await Promise.all(
    (Object.keys(ACHIEVEMENTS) as AchievementId[]).map(
      async (id): Promise<AchievementResult> => {
        const sources = await counters[id](octokit, user.login, privateAccess);
        const both = [sources.public, sources.private];
        return {
          id,
          sources,
          progress: achievementProgress(
            ACHIEVEMENTS[id],
            both.reduce(
              (sum, source) =>
                source.status === "unavailable" ? sum : sum + source.count,
              0,
            ),
          ),
          partial: both.some(
            (source) =>
              source.status === "incomplete" ||
              (source.status === "unavailable" &&
                (source.reason === "failed" ||
                  source.reason === "rate_limited")),
          ),
        };
      },
    ),
  );
  return {
    userId: user.id,
    selectedRepositoriesOnly:
      privateAccess.status === "available" && privateAccess.selectedOnly,
    achievements,
    fetchedAt: new Date().toISOString(),
  };
}

/** Whose numbers to load comes from the session only, never from the request. */
export async function createAchievementsResponse(
  request: Request,
  config: AuthConfig | null,
  takeRequest: (userId: number) => number | null,
  fetcher: typeof fetch = fetch,
) {
  const responseHeaders = privateHeaders();
  try {
    if (!config) throw new GitHubApiError("UNAUTHENTICATED");
    const session = await openSession(request, responseHeaders, config);
    if (!session.data) throw new GitHubApiError("UNAUTHENTICATED");
    const wait = takeRequest(session.data.userId);
    if (wait !== null) throw new GitHubApiError("TOO_MANY_REQUESTS", wait);
    try {
      const data = await loadAchievements(
        session.data,
        createUserClient(session.data.accessToken, fetcher),
      );
      return Response.json(data, { headers: responseHeaders });
    } catch (error) {
      if (error instanceof GitHubApiError && error.code === "SESSION_EXPIRED")
        session.destroy();
      throw error;
    }
  } catch (error) {
    return privateErrorResponse(error, responseHeaders);
  }
}
