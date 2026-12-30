import type { AchievementId } from "@/lib/achievements/definitions";
import { getAuthConfig } from "@/lib/server/auth/config";
import { createAchievementsResponse } from "@/lib/server/github/achievement-service";
import { createRequestLimit } from "@/lib/server/request-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

// Finding co-authored commits takes up to a few hundred GitHub requests.
const limits: Record<AchievementId, ReturnType<typeof createRequestLimit>> = {
  "pull-shark": createRequestLimit(6, 60_000),
  "pair-extraordinaire": createRequestLimit(2, 60_000),
};

export function GET(request: Request) {
  return createAchievementsResponse(request, getAuthConfig(), (userId, id) =>
    limits[id](userId),
  );
}
