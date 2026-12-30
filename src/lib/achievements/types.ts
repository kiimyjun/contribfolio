import type {
  AchievementId,
  AchievementTier,
} from "@/lib/achievements/definitions";
import type {
  AchievementProgress,
  BadgeEstimate,
} from "@/lib/achievements/progress";
import type { ApiFailureResponse } from "@/lib/github/api-error";

/**
 * One side of a count. A source that could not be read has no number, so it is
 * never mistaken for a real zero.
 */
export type SourceCount =
  | { status: "complete" | "incomplete"; count: number }
  | {
      status: "unavailable";
      reason: "not_installed" | "not_permitted" | "rate_limited" | "failed";
    };

/**
 * What the public GitHub profile shows. A badge that is not there may be hidden
 * or on a private profile, so that never means it was not earned.
 */
export type PublicBadge =
  | { status: "earned"; tier: AchievementTier }
  | { status: "not_shown" }
  | { status: "unavailable" };

export type AchievementResult = {
  id: AchievementId;
  /** The tier GitHub itself shows. */
  badge: PublicBadge;
  /** Progress from that tier, using the API count where it says more. */
  estimate: BadgeEstimate;
  /** From the API count alone; a lower bound when `partial`. */
  progress: AchievementProgress;
  sources: { public: SourceCount; private: SourceCount };
  /** A lookup failed or GitHub returned incomplete results. */
  partial: boolean;
};

export type AchievementsData = {
  /** The signed-in GitHub account that the numbers belong to. */
  userId: number;
  /** The app was given selected repositories only, at least in one account. */
  selectedRepositoriesOnly: boolean;
  achievements: AchievementResult[];
  fetchedAt: string;
};

export type AchievementsApiResponse = AchievementsData | ApiFailureResponse;
