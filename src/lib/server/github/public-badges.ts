import "server-only";
import { load } from "cheerio/slim";
import type {
  AchievementId,
  AchievementTier,
} from "@/lib/achievements/definitions";
import type { PublicBadge } from "@/lib/achievements/types";

/** GitHub names the picture of each tier, as in `pull-shark-bronze-a37a….png`. */
const TIER_BY_PICTURE: Record<string, AchievementTier> = {
  default: "Base",
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
};

/**
 * Finds a badge on a profile page. `null` means that the page is not what we
 * expect, so nothing can be concluded from it.
 */
export function parsePublicBadge(
  html: string,
  userId: number,
  id: AchievementId,
): PublicBadge | null {
  const $ = load(html);
  const owner = $('meta[name="octolytics-dimension-user_id"]').attr("content");
  if (owner !== String(userId)) return null;

  const pictures = $('img[alt^="Achievement: "]')
    .toArray()
    .map((image) => $(image).attr("src")?.split("/").at(-1) ?? "");
  if (!pictures.length) return null;
  const variants = new Set(
    pictures
      .filter((file) => file.startsWith(`${id}-`))
      .map((file) => file.slice(id.length + 1).split(/[-.]/)[0]),
  );
  if (!variants.size) return { status: "not_shown" };
  const tier = TIER_BY_PICTURE[[...variants][0]];
  return variants.size === 1 && tier ? { status: "earned", tier } : null;
}

/**
 * Reads the tier that GitHub itself shows. No GitHub API has this, so it comes
 * from the public profile, at an address that GitHub's robots.txt allows. The
 * request is anonymous: the user's token never leaves for a web page.
 */
export async function readPublicBadge(
  user: { id: number; login: string },
  id: AchievementId,
  fetcher: typeof fetch,
): Promise<PublicBadge> {
  try {
    const response = await fetcher(
      `https://github.com/${encodeURIComponent(user.login)}?tab=achievements&achievement=${id}`,
      {
        headers: { Accept: "text/html", "User-Agent": "contribfolio/0.1.0" },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
      },
    );
    // The page exists only for a badge that everyone can see. It is missing for
    // one that was not earned, but also for one the user keeps hidden.
    if (response.status === 404) return { status: "not_shown" };
    if (!response.ok) return { status: "unavailable" };
    return (
      parsePublicBadge(await response.text(), user.id, id) ?? {
        status: "unavailable",
      }
    );
  } catch {
    return { status: "unavailable" };
  }
}
