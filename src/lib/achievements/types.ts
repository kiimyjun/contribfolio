import type { AchievementId } from "@/lib/achievements/definitions";
import type { AchievementProgress } from "@/lib/achievements/progress";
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

export type AchievementResult = {
  id: AchievementId;
  /** From the sources that were read; a lower bound when `partial`. */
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
