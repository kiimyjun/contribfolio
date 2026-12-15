import { getPublicPrPortfolio } from "@/lib/server/github/contributions";
import { createPortfolioResponse } from "@/lib/server/github/portfolio-service";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> },
) {
  const { username } = await params;
  return createPortfolioResponse(
    username,
    new URL(request.url).searchParams,
    getPublicPrPortfolio,
  );
}
