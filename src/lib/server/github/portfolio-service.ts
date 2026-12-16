import "server-only";
import type { PortfolioData } from "@/lib/github/portfolio";
import { publicSiteOrigin } from "@/lib/github/readme-config";
import {
  DEFAULT_ACTION_REF,
  normalizeActionRef,
} from "@/lib/github/readme-action";
import { normalizeGitHubUsername } from "@/lib/github/username";
import {
  createErrorResponse,
  GitHubApiError,
} from "@/lib/server/github/errors";

export async function createPortfolioResponse(
  input: string,
  params: URLSearchParams,
  lookup: (username: string) => Promise<PortfolioData>,
  siteUrl: string | null = null,
  actionRef = DEFAULT_ACTION_REF,
) {
  try {
    const username = normalizeGitHubUsername(input);
    if (!username) throw new GitHubApiError("INVALID_USERNAME");
    if (params.size > 0) throw new GitHubApiError("INVALID_QUERY");
    const portfolio = await lookup(username);
    return Response.json(
      {
        portfolio,
        siteUrl: publicSiteOrigin(siteUrl ?? ""),
        actionRef: normalizeActionRef(actionRef),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return createErrorResponse(error);
  }
}
