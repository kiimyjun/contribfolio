import "server-only";
import { createErrorResponse } from "@/lib/server/github/errors";

/** Headers for anything that depends on who is signed in. */
export function privateHeaders() {
  return new Headers({
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
  });
}

/** `headers` may carry cookie changes, so they win over the error's own. */
export function privateErrorResponse(error: unknown, headers: Headers) {
  const response = createErrorResponse(error);
  for (const [name, value] of response.headers)
    if (!headers.has(name)) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
}

/**
 * True only for requests made by this site's own pages. Browsers always send
 * `Sec-Fetch-Site` or `Origin` with a POST, so requests with neither fail.
 */
export function isSameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  try {
    return (
      new URL(request.headers.get("origin") ?? "").host ===
      (request.headers.get("host") ?? new URL(request.url).host)
    );
  } catch {
    return false;
  }
}
