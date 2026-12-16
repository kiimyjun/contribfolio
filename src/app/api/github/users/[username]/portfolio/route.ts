import { getPublicPortfolio } from "@/lib/server/github/contributions";
import { createPortfolioResponse } from "@/lib/server/github/portfolio-service";
import { resolveReadmeSiteOrigin } from "@/lib/github/readme-config";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> },
) {
  const { username } = await params;
  const url = new URL(request.url);
  return createPortfolioResponse(
    username,
    url.searchParams,
    getPublicPortfolio,
    resolveReadmeSiteOrigin({
      configuredUrl: process.env.NEXT_PUBLIC_SITE_URL,
      productionHostname: process.env.VERCEL_PROJECT_PRODUCTION_URL,
      requestOrigin: url.origin,
    }),
    process.env.VERCEL_GIT_COMMIT_SHA,
  );
}
