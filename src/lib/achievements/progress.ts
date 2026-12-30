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
