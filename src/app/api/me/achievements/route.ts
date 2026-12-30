import { getAuthConfig } from "@/lib/server/auth/config";
import { createAchievementsResponse } from "@/lib/server/github/achievement-service";
import { createRequestLimit } from "@/lib/server/request-limit";

export const runtime = "nodejs";

const takeRequest = createRequestLimit(6, 60_000);

export function GET(request: Request) {
  return createAchievementsResponse(request, getAuthConfig(), takeRequest);
}
