export type AchievementTier = "Base" | "Bronze" | "Silver" | "Gold";

export type AchievementDefinition = {
  name: string;
  /** What is counted, as in "56 PRs until Silver". */
  unit: { one: string; other: string };
  /** Ascending. Anything below the first threshold is locked. */
  tiers: readonly { tier: AchievementTier; threshold: number }[];
};

/**
 * Achievements the dashboard can measure. To add one, define its tiers here and
 * its counting in the `counters` of `achievement-service.ts`.
 */
export const ACHIEVEMENTS = {
  "pull-shark": {
    name: "Pull Shark",
    unit: { one: "PR", other: "PRs" },
    tiers: [
      { tier: "Base", threshold: 2 },
      { tier: "Bronze", threshold: 16 },
      { tier: "Silver", threshold: 128 },
      { tier: "Gold", threshold: 1024 },
    ],
  },
} as const satisfies Record<string, AchievementDefinition>;

export type AchievementId = keyof typeof ACHIEVEMENTS;
