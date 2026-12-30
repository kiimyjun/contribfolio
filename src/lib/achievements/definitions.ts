export type AchievementTier = "Base" | "Bronze" | "Silver" | "Gold";

export type AchievementDefinition = {
  name: string;
  /** What is counted, as in "56 PRs until Silver". */
  unit: { one: string; other: string };
  /** Ascending. Anything below the first threshold is locked. */
  tiers: readonly { tier: AchievementTier; threshold: number }[];
  /** GitHub offers no total, so only what could be confirmed is counted. */
  lowerBound?: true;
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
  "pair-extraordinaire": {
    name: "Pair Extraordinaire",
    unit: { one: "co-authored PR", other: "co-authored PRs" },
    tiers: [
      { tier: "Base", threshold: 1 },
      { tier: "Bronze", threshold: 10 },
      { tier: "Silver", threshold: 24 },
      { tier: "Gold", threshold: 48 },
    ],
    lowerBound: true,
  },
} as const satisfies Record<string, AchievementDefinition>;

export type AchievementId = keyof typeof ACHIEVEMENTS;

/** In the order the dashboard shows them. */
export const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS) as AchievementId[];

/** Steps through the achievements and wraps around at both ends. */
export function adjacentAchievement(id: AchievementId, offset: 1 | -1) {
  const { length } = ACHIEVEMENT_IDS;
  return ACHIEVEMENT_IDS[
    (ACHIEVEMENT_IDS.indexOf(id) + offset + length) % length
  ];
}

export function isAchievementId(value: string): value is AchievementId {
  return Object.hasOwn(ACHIEVEMENTS, value);
}
