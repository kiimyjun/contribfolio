import { getPublicGitHubProfile } from "@/lib/server/github/profile";
import { createProfileResponse } from "@/lib/server/github/profile-service";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ username: string }> },
) {
  const { username } = await params;
  return createProfileResponse(username, getPublicGitHubProfile);
}
