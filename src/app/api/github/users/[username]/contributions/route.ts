import { getContributionSnapshot } from "@/lib/server/github/contributions";
import { createContributionsResponse } from "@/lib/server/github/contributions-service";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> },
) {
  const { username } = await params;
  return createContributionsResponse(
    username,
    new URL(request.url).searchParams,
    getContributionSnapshot,
  );
}
