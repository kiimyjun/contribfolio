"use client";

import { useSyncExternalStore } from "react";
import {
  createSessionStore,
  LOADING_SESSION,
} from "@/lib/client/session-store";

let store: ReturnType<typeof createSessionStore> | null = null;

export function sessionStore() {
  if (store) return store;
  store = createSessionStore(
    (...request) => fetch(...request),
    typeof BroadcastChannel === "undefined"
      ? null
      : new BroadcastChannel("contribfolio-session"),
  );
  const { reload } = store;
  // The back button can bring back a page from before a logout.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) void reload();
  });
  void reload();
  return store;
}

const subscribeNothing = () => () => {};

/** With `enabled` false nothing is requested and nobody is ever signed in. */
export function useSession(enabled: boolean) {
  return useSyncExternalStore(
    enabled
      ? (listener) => sessionStore().subscribe(listener)
      : subscribeNothing,
    () => (enabled ? sessionStore().getState() : LOADING_SESSION),
    () => LOADING_SESSION,
  );
}
