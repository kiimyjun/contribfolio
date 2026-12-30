import "server-only";
import { Octokit } from "octokit";

/**
 * Acts as the signed-in user. It shares nothing with the public client: no
 * GITHUB_TOKEN, no cached instance, and no cached responses.
 */
export function createUserClient(
  accessToken: string,
  fetcher: typeof fetch = fetch,
) {
  return new Octokit({
    auth: accessToken,
    userAgent: "contribfolio/0.1.0",
    request: {
      fetch: (url: string, init: RequestInit) =>
        fetcher(url, {
          ...init,
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        }),
    },
    retry: { enabled: false },
    throttle: { enabled: false },
  });
}
