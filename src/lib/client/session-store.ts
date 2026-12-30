import type { SessionApiResponse, SessionUser } from "@/lib/session";

export type SessionState = {
  status: "loading" | "ready";
  user: SessionUser | null;
  installUrl: string | null;
  /** Set when GitHub ended the login, to explain why the numbers are gone. */
  expiredUserId: number | null;
};

export const LOADING_SESSION: SessionState = {
  status: "loading",
  user: null,
  installUrl: null,
  expiredUserId: null,
};
const SIGNED_OUT: SessionState = { ...LOADING_SESSION, status: "ready" };

/** Personal numbers may be shown only on the signed-in account's own profile. */
export function isOwnProfile(
  session: SessionState,
  profile: { id: number } | null,
): boolean {
  return Boolean(profile && session.user && session.user.id === profile.id);
}

type Channel = Pick<BroadcastChannel, "postMessage" | "onmessage">;

/**
 * Who is signed in, shared by every component and kept in memory only. Tabs
 * tell each other the current user ID, and drop theirs when it differs.
 */
export function createSessionStore(
  fetcher: typeof fetch,
  channel: Channel | null,
) {
  let state = LOADING_SESSION;
  let version = 0;
  const listeners = new Set<() => void>();

  function set(next: SessionState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function announce() {
    channel?.postMessage(state.user?.id ?? null);
  }

  /** Hides personal data right away, then asks the server who is signed in. */
  async function reload() {
    const current = ++version;
    set(LOADING_SESSION);
    let session: SessionApiResponse["session"] = null;
    let known = false;
    try {
      const response = await fetcher("/api/auth/session", {
        cache: "no-store",
      });
      if (response.ok) {
        ({ session } = (await response.json()) as SessionApiResponse);
        known = true;
      }
    } catch {
      // Treated as signed out: public features do not depend on this.
    }
    if (current !== version) return;
    set(session ? { ...SIGNED_OUT, ...session } : SIGNED_OUT);
    if (known) announce();
  }

  if (channel)
    channel.onmessage = ({ data }) => {
      if (state.status === "ready" && data !== (state.user?.id ?? null))
        void reload();
    };

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reload,
    /** The server no longer accepts this login. */
    expire() {
      version++;
      set({ ...SIGNED_OUT, expiredUserId: state.user?.id ?? null });
      announce();
    },
    /** Resolves to false when the server could not be reached. */
    async logout() {
      const current = ++version;
      set(SIGNED_OUT);
      const done = await fetcher("/api/auth/logout", { method: "POST" }).then(
        (response) => response.ok,
        () => false,
      );
      if (done) announce();
      else if (current === version) await reload();
      return done;
    },
  };
}
