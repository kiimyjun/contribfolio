import "server-only";
import type { Octokit } from "octokit";
import {
  ACHIEVEMENTS,
  isAchievementId,
  type AchievementDefinition,
  type AchievementId,
} from "@/lib/achievements/definitions";
import {
  achievementProgress,
  estimateFromBadge,
} from "@/lib/achievements/progress";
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
import {
  createCoAuthoredCounter,
  type GitHubAccount,
  type Visibility,
} from "@/lib/server/github/co-authored-pulls";
import { GitHubApiError, mapUserError } from "@/lib/server/github/errors";
import { readPublicBadge } from "@/lib/server/github/public-badges";

const headers = { "X-GitHub-Api-Version": "2026-03-10" };

type Unavailable = Extract<SourceCount, { status: "unavailable" }>;
type PrivateAccess =
  { status: "available"; selectedOnly: boolean } | Unavailable;
type Counter = (
  octokit: Octokit,
  user: GitHubAccount,
) => (visibility: Visibility) => Promise<SourceCount>;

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
const countMergedPullRequests: Counter =
  (octokit, { login }) =>
  async (visibility) => {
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
  };

/** `error` is set when neither side could be counted. */
async function countSources(
  count: ReturnType<Counter>,
  privateAccess: PrivateAccess,
): Promise<{
  sources: AchievementResult["sources"];
  error: GitHubApiError | null;
}> {
  const [publicPrs, privatePrs] = await Promise.allSettled([
    count("public"),
    privateAccess.status === "available" ? count("private") : privateAccess,
  ]);
  const read = (result: PromiseSettledResult<SourceCount>) =>
    result.status === "fulfilled"
      ? result.value
      : unavailable(mapUserError(result.reason));
  const sources = { public: read(publicPrs), private: read(privatePrs) };
  return {
    sources,
    error:
      publicPrs.status === "rejected" &&
      sources.private.status === "unavailable"
        ? mapUserError(publicPrs.reason)
        : null,
  };
}

const counters: Record<AchievementId, Counter> = {
  "pull-shark": countMergedPullRequests,
  "pair-extraordinaire": createCoAuthoredCounter,
};

async function loadAchievement(
  session: Pick<Session, "userId">,
  octokit: Octokit,
  id: AchievementId,
  fetcher: typeof fetch,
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

  const [{ sources, error }, badge] = await Promise.all([
    countSources(counters[id](octokit, user), privateAccess),
    readPublicBadge(user, id, fetcher),
  ]);
  // The badge alone still tells the tier and the least that it takes.
  if (error && badge.status !== "earned") throw error;
  const definition: AchievementDefinition = ACHIEVEMENTS[id];
  const both = [sources.public, sources.private];
  const progress = achievementProgress(
    definition,
    both.reduce(
      (sum, source) =>
        source.status === "unavailable" ? sum : sum + source.count,
      0,
    ),
  );
  const selectedRepositoriesOnly =
    privateAccess.status === "available" && privateAccess.selectedOnly;
  const result: AchievementResult = {
    id,
    badge,
    estimate: estimateFromBadge(
      definition,
      progress,
      badge.status === "earned" ? badge.tier : null,
      Boolean(definition.lowerBound) ||
        selectedRepositoriesOnly ||
        both.some(({ status }) => status !== "complete"),
    ),
    sources,
    progress,
    partial: both.some(
      (source) =>
        source.status === "incomplete" ||
        (source.status === "unavailable" &&
          (source.reason === "failed" || source.reason === "rate_limited")),
    ),
  };
  return {
    userId: user.id,
    selectedRepositoriesOnly,
    achievements: [result],
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * The request may choose the badge. Whose numbers to load comes from the session
 * only, never from the request.
 */
export async function createAchievementsResponse(
  request: Request,
  config: AuthConfig | null,
  takeRequest: (userId: number, id: AchievementId) => number | null,
  fetcher: typeof fetch = fetch,
) {
  const responseHeaders = privateHeaders();
  try {
    if (!config) throw new GitHubApiError("UNAUTHENTICATED");
    const session = await openSession(request, responseHeaders, config);
    if (!session.data) throw new GitHubApiError("UNAUTHENTICATED");
    const id =
      new URL(request.url).searchParams.get("achievement") ?? "pull-shark";
    if (!isAchievementId(id)) throw new GitHubApiError("INVALID_QUERY");
    const wait = takeRequest(session.data.userId, id);
    if (wait !== null) throw new GitHubApiError("TOO_MANY_REQUESTS", wait);
    try {
      const data = await loadAchievement(
        session.data,
        createUserClient(session.data.accessToken, fetcher),
        id,
        fetcher,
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
