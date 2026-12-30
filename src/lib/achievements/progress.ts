import type {
  AchievementDefinition,
  AchievementTier,
} from "@/lib/achievements/definitions";

export type AchievementProgress = {
  count: number;
  tier: AchievementTier | "Locked";
  /** Null once the highest tier is reached. */
  next: { tier: AchievementTier; threshold: number; remaining: number } | null;
  /** Share of the next threshold, rounded down to two decimals. */
  percent: number;
};

export function achievementProgress(
  { tiers }: Pick<AchievementDefinition, "tiers">,
  count: number,
): AchievementProgress {
  const next = tiers.find(({ threshold }) => count < threshold);
  return {
    count,
    tier:
      tiers.findLast(({ threshold }) => count >= threshold)?.tier ?? "Locked",
    next: next ? { ...next, remaining: next.threshold - count } : null,
    percent: next ? Math.floor((count * 10_000) / next.threshold) / 100 : 100,
  };
}

export type BadgeEstimate = {
  /** The larger of the API count and what the badge proves, never their sum. */
  count: number;
  /** The badge proves more than the API could find. */
  raised: boolean;
  /** The real count may be higher, so what remains may be less. */
  minimum: boolean;
  /** The tier after the current one. Null once the highest tier is reached. */
  next: { tier: AchievementTier; threshold: number; remaining: number } | null;
  /** Share of the next threshold, rounded down to two decimals. */
  percent: number;
};

/**
 * Combines the tier on the profile with the API count. The tier decides what
 * comes next: GitHub can show a lower one than our count suggests, because it
 * does not publish its rules and users can leave out private contributions.
 */
export function estimateFromBadge(
  definition: Pick<AchievementDefinition, "tiers">,
  counted: AchievementProgress,
  earned: AchievementTier | null,
  countIsMinimum: boolean,
): BadgeEstimate {
  const { tiers } = definition;
  const current = tiers.findIndex(({ tier }) => tier === earned);
  const proven = tiers[current]?.threshold ?? 0;
  const count = Math.max(counted.count, proven);
  const raised = count > counted.count;
  const next = earned ? tiers[current + 1] : counted.next;
  return {
    count,
    raised,
    minimum: raised || countIsMinimum,
    next: next
      ? {
          tier: next.tier,
          threshold: next.threshold,
          remaining: Math.max(next.threshold - count, 0),
        }
      : null,
    percent: next
      ? Math.min(Math.floor((count * 10_000) / next.threshold) / 100, 100)
      : 100,
  };
}
