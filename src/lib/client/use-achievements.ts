"use client";

import { useSyncExternalStore } from "react";
import type { AchievementsData } from "@/lib/achievements/types";
import {
  createAchievementStore,
  NO_ACHIEVEMENTS,
} from "@/lib/client/achievement-store";
import { requestApi, type ResourceSpec } from "@/lib/client/api-resource";
import { sessionStore } from "@/lib/client/use-session";

const RESOURCE: ResourceSpec<AchievementsData> = {
  timeoutMs: 60_000,
  fallback: "진행률을 불러오지 못했어요. 잠시 후 다시 시도해주세요.",
  select: (payload) =>
    payload && typeof payload === "object" && "achievements" in payload
      ? (payload as AchievementsData)
      : undefined,
};

let store: ReturnType<typeof createAchievementStore> | null = null;

export function achievementStore() {
  store ??= createAchievementStore(
    (id, signal) =>
      requestApi(`/api/me/achievements?achievement=${id}`, signal, RESOURCE),
    sessionStore(),
  );
  return store;
}

export function useAchievements() {
  return useSyncExternalStore(
    (listener) => achievementStore().subscribe(listener),
    () => achievementStore().getState(),
    () => NO_ACHIEVEMENTS,
  );
}
