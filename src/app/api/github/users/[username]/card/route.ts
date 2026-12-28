import { getPublicCardSource } from "@/lib/server/github/contributions";
import {
  getPublicIssue,
  getPublicPullRequest,
} from "@/lib/server/github/public-issue";
import { createReadmeCardResponse } from "@/lib/server/github/readme-card-service";

export const runtime = "nodejs";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> },
) {
  const { username } = await params;
  return createReadmeCardResponse(
    username,
    new URL(request.url).searchParams,
    getPublicCardSource,
    getPublicIssue,
    getPublicPullRequest,
  );
}
