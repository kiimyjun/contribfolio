import type { AchievementId } from "@/lib/achievements/definitions";
import type { AchievementsData } from "@/lib/achievements/types";
import type { SessionState } from "@/lib/client/session-store";

export type AchievementState = {
  /** The last successful answer stays while it is refreshed. */
  data: AchievementsData | null;
  error: unknown;
  loading: boolean;
};
export type AchievementStates = Partial<
  Record<AchievementId, AchievementState>
>;

export const NO_ACHIEVEMENTS: AchievementStates = {};

type Session = {
  getState: () => Pick<SessionState, "user">;
  subscribe: (listener: () => void) => unknown;
};

/**
 * The signed-in account's numbers, kept in memory only. Each badge is requested
 * once and then reused, and everything is dropped when the account changes.
 */
export function createAchievementStore(
  request: (
    id: AchievementId,
    signal: AbortSignal,
  ) => Promise<AchievementsData>,
  session: Session,
) {
  let states = NO_ACHIEVEMENTS;
  let account = new AbortController();
  let userId = session.getState().user?.id;
  const listeners = new Set<() => void>();

  function set(next: AchievementStates) {
    states = next;
    for (const listener of listeners) listener();
  }

  async function fetchNow(id: AchievementId) {
    const { signal } = account;
    const data = states[id]?.data ?? null;
    set({ ...states, [id]: { data, error: null, loading: true } });
    const next = await request(id, signal).then(
      (fresh) => ({ data: fresh, error: null, loading: false }),
      (error: unknown) => ({ data, error, loading: false }),
    );
    if (!signal.aborted) set({ ...states, [id]: next });
  }

  session.subscribe(() => {
    const next = session.getState().user?.id;
    if (next === userId) return;
    userId = next;
    account.abort();
    account = new AbortController();
    set(NO_ACHIEVEMENTS);
  });

  return {
    getState: () => states,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Does nothing if this badge was already requested, even if it failed. */
    async load(id: AchievementId) {
      if (!states[id]) await fetchNow(id);
    },
    async refresh(id: AchievementId) {
      if (!states[id]?.loading) await fetchNow(id);
    },
  };
}
