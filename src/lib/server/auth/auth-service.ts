import "server-only";
import * as oauth from "oauth4webapi";
import type { SessionApiResponse } from "@/lib/session";
import { avatarUrl } from "@/lib/github/profile";
import { normalizeGitHubUsername } from "@/lib/github/username";
import type { AuthConfig } from "@/lib/server/auth/config";
import {
  isSameOrigin,
  privateErrorResponse,
  privateHeaders,
} from "@/lib/server/auth/responses";
import {
  openLoginAttempt,
  openSession,
  SESSION_SECONDS,
} from "@/lib/server/auth/session";
import { createUserClient } from "@/lib/server/auth/user-client";
import { GitHubApiError } from "@/lib/server/github/errors";

// https://github.com/.well-known/oauth-authorization-server/login/oauth
const GITHUB: oauth.AuthorizationServer = {
  issuer: "https://github.com/login/oauth",
  authorization_endpoint: "https://github.com/login/oauth/authorize",
  token_endpoint: "https://github.com/login/oauth/access_token",
};

/** Only a GitHub username is ever carried over, so no other page is reachable. */
function dashboardPath(username: string | null, notice?: "denied" | "failed") {
  const params = new URLSearchParams();
  if (username) params.set("user", username);
  if (notice) params.set("auth", notice);
  return `/${params.size ? `?${params}` : ""}`;
}

function redirect(location: string, headers: Headers) {
  headers.set("Location", location);
  return new Response(null, { status: 303, headers });
}

function callbackUrl(request: Request) {
  return `${new URL(request.url).origin}/api/auth/callback`;
}

export async function createLoginResponse(
  request: Request,
  config: AuthConfig | null,
) {
  const headers = privateHeaders();
  if (!config)
    return privateErrorResponse(
      new GitHubApiError("LOGIN_UNAVAILABLE"),
      headers,
    );
  if (!isSameOrigin(request))
    return privateErrorResponse(
      new GitHubApiError("CROSS_SITE_REQUEST"),
      headers,
    );
  const user = await request.formData().then(
    (form) => form.get("user"),
    () => null,
  );
  const attempt = await openLoginAttempt(request, headers, config);
  attempt.state = oauth.generateRandomState();
  attempt.codeVerifier = oauth.generateRandomCodeVerifier();
  attempt.returnTo =
    typeof user === "string" ? normalizeGitHubUsername(user) : null;
  await attempt.save();

  const url = new URL(GITHUB.authorization_endpoint!);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: callbackUrl(request),
    state: attempt.state,
    code_challenge: await oauth.calculatePKCECodeChallenge(
      attempt.codeVerifier,
    ),
    code_challenge_method: "S256",
    // Without this, logging out and in again silently picks the same account.
    prompt: "select_account",
  }).toString();
  return redirect(url.href, headers);
}

export async function createCallbackResponse(
  request: Request,
  config: AuthConfig | null,
  fetcher: typeof fetch = fetch,
) {
  const headers = privateHeaders();
  if (!config) return redirect(dashboardPath(null, "failed"), headers);
  const attempt = await openLoginAttempt(request, headers, config);
  const { state, codeVerifier, returnTo = null } = attempt;
  // An attempt works once, whatever its outcome.
  attempt.destroy();
  try {
    if (!state || !codeVerifier) throw new Error("No login attempt");
    const client: oauth.Client = { client_id: config.clientId };
    const parameters = oauth.validateAuthResponse(
      GITHUB,
      client,
      new URL(request.url),
      state,
    );
    const token = await oauth.processAuthorizationCodeResponse(
      GITHUB,
      client,
      await oauth.authorizationCodeGrantRequest(
        GITHUB,
        client,
        oauth.ClientSecretPost(config.clientSecret),
        parameters,
        callbackUrl(request),
        codeVerifier,
        {
          signal: AbortSignal.timeout(10_000),
          [oauth.customFetch]: (url, init) =>
            fetcher(url, { ...init, cache: "no-store" } as RequestInit),
        },
      ),
    );
    const { data: user } = await createUserClient(
      token.access_token,
      fetcher,
    ).rest.users.getAuthenticated();
    const session = await openSession(request, headers, config);
    // The refresh token is dropped on purpose: a session ends with its token.
    await session.save({
      userId: user.id,
      login: user.login,
      accessToken: token.access_token,
      expiresAt:
        Date.now() +
        Math.min(token.expires_in ?? SESSION_SECONDS, SESSION_SECONDS) * 1000,
    });
    return redirect(dashboardPath(returnTo ?? user.login), headers);
  } catch (error) {
    const denied =
      error instanceof oauth.AuthorizationResponseError &&
      error.error === "access_denied";
    return redirect(
      dashboardPath(returnTo, denied ? "denied" : "failed"),
      headers,
    );
  }
}

/** Ends the token at GitHub too, so that a copied cookie stops working. */
async function revokeToken(
  accessToken: string,
  config: AuthConfig,
  fetcher: typeof fetch,
) {
  const credentials = `${config.clientId}:${config.clientSecret}`;
  try {
    await fetcher(
      `https://api.github.com/applications/${encodeURIComponent(config.clientId)}/token`,
      {
        method: "DELETE",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Basic ${Buffer.from(credentials).toString("base64")}`,
          "Content-Type": "application/json",
          "User-Agent": "contribfolio/0.1.0",
          "X-GitHub-Api-Version": "2026-03-10",
        },
        body: JSON.stringify({ access_token: accessToken }),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      },
    );
  } catch {
    // The cookie is already gone, and the token expires by itself.
  }
}

export async function createLogoutResponse(
  request: Request,
  config: AuthConfig | null,
  defer: (task: () => Promise<void>) => void,
  fetcher: typeof fetch = fetch,
) {
  const headers = privateHeaders();
  if (!isSameOrigin(request))
    return privateErrorResponse(
      new GitHubApiError("CROSS_SITE_REQUEST"),
      headers,
    );
  if (config) {
    const session = await openSession(request, headers, config);
    const token = session.data?.accessToken;
    session.destroy();
    if (token) defer(() => revokeToken(token, config, fetcher));
  }
  return new Response(null, { status: 204, headers });
}

export async function createSessionResponse(
  request: Request,
  config: AuthConfig | null,
) {
  const headers = privateHeaders();
  const session = config && (await openSession(request, headers, config)).data;
  return Response.json(
    {
      session: session
        ? {
            user: {
              id: session.userId,
              login: session.login,
              avatarUrl: avatarUrl(session.userId),
            },
            installUrl: config.installUrl,
          }
        : null,
    } satisfies SessionApiResponse,
    { headers },
  );
}

/**
 * Where GitHub sends people after they install the app. Its query parameters
 * can be forged, so they are ignored and access is always read from GitHub.
 */
export async function createSetupResponse(
  request: Request,
  config: AuthConfig | null,
) {
  const headers = privateHeaders();
  const session = config && (await openSession(request, headers, config)).data;
  return redirect(dashboardPath(session?.login ?? null), headers);
}
