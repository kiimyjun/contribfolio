import "server-only";
import { getIronSession, webCookies } from "iron-session";
import type { AuthConfig } from "@/lib/server/auth/config";

/** The GitHub user access token lives only in this encrypted cookie. */
export type Session = {
  userId: number;
  login: string;
  accessToken: string;
  expiresAt: number;
};

/** What the callback needs to finish the login that this browser started. */
export type LoginAttempt = {
  state: string;
  codeVerifier: string;
  returnTo: string | null;
};

export const SESSION_SECONDS = 8 * 60 * 60;
const LOGIN_ATTEMPT_SECONDS = 10 * 60;

function openCookie<T extends object>(
  request: Request,
  headers: Headers,
  config: AuthConfig,
  name: string,
  ttl: number,
) {
  // Browsers accept `__Host-` and Secure cookies only over HTTPS.
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(request.url).hostname,
  );
  return getIronSession<T>(webCookies(request, headers), {
    cookieName: `${local ? "" : "__Host-"}contribfolio-${name}`,
    password: config.sessionSecret,
    ttl,
    cookieOptions: {
      httpOnly: true,
      secure: !local,
      sameSite: "lax",
      path: "/",
    },
  });
}

/** Cookie changes are written to `headers`, which must reach the response. */
export async function openSession(
  request: Request,
  headers: Headers,
  config: AuthConfig,
) {
  const cookie = await openCookie<Session>(
    request,
    headers,
    config,
    "session",
    SESSION_SECONDS,
  );
  const { userId, login, accessToken, expiresAt } = cookie;
  return {
    data:
      userId && login && accessToken && expiresAt && expiresAt > Date.now()
        ? { userId, login, accessToken, expiresAt }
        : null,
    async save(session: Session) {
      Object.assign(cookie, session);
      await cookie.save();
    },
    destroy: () => cookie.destroy(),
  };
}

export function openLoginAttempt(
  request: Request,
  headers: Headers,
  config: AuthConfig,
) {
  return openCookie<LoginAttempt>(
    request,
    headers,
    config,
    "login",
    LOGIN_ATTEMPT_SECONDS,
  );
}
