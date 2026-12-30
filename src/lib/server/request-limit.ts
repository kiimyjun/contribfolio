import "server-only";

/**
 * Sliding-window limit per key, kept in this server instance's memory. GitHub's
 * own per-user quota still applies across instances.
 */
export function createRequestLimit(limit: number, windowMs: number) {
  const requests = new Map<number, number[]>();
  /** Records a request, or returns the seconds to wait before the next one. */
  return function take(key: number, now = Date.now()): number | null {
    for (const [other, times] of requests)
      if (now - times.at(-1)! >= windowMs) requests.delete(other);
    const recent = (requests.get(key) ?? []).filter(
      (time) => now - time < windowMs,
    );
    if (recent.length >= limit)
      return Math.ceil((recent[0] + windowMs - now) / 1000);
    requests.set(key, [...recent, now]);
    return null;
  };
}
