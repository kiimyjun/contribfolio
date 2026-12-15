import "server-only";
import type { PortfolioData } from "@/lib/github/portfolio";
import { normalizeGitHubUsername } from "@/lib/github/username";
import {
  createErrorResponse,
  GitHubApiError,
} from "@/lib/server/github/errors";

export async function createPortfolioResponse(
  input: string,
  params: URLSearchParams,
  lookup: (username: string) => Promise<PortfolioData>,
) {
  try {
    const username = normalizeGitHubUsername(input);
    if (!username) throw new GitHubApiError("INVALID_USERNAME");
    if (params.size > 0) throw new GitHubApiError("INVALID_QUERY");
    const portfolio = await lookup(username);
    return Response.json(
      { portfolio },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return createErrorResponse(error);
  }
}
