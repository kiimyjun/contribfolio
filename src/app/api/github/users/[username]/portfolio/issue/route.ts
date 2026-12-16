import { getPublicIssue } from "@/lib/server/github/public-issue";
import { createPublicIssueResponse } from "@/lib/server/github/public-issue-service";
import { getPublicGitHubProfile } from "@/lib/server/github/profile";

export const runtime = "nodejs";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> },
) {
  const { username } = await params;
  return createPublicIssueResponse(
    username,
    new URL(request.url).searchParams,
    async (user, repository, number) => {
      await getPublicGitHubProfile(user);
      return getPublicIssue(repository, number);
    },
  );
}
