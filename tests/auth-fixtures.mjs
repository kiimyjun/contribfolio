import { getAuthConfig } from "../src/lib/server/auth/config.ts";
import {
  createCallbackResponse,
  createLoginResponse,
} from "../src/lib/server/auth/auth-service.ts";

export const origin = "https://contribfolio.example";
export const secrets = {
  client: "app-secret-sentinel",
  session: "session-secret-sentinel-0123456789abcdef",
  token: "ghu_user-token-sentinel",
  refresh: "ghr_refresh-token-sentinel",
  server: "ghp_server-token-sentinel",
};
export const env = {
  GITHUB_APP_CLIENT_ID: "Iv23testclient",
  GITHUB_APP_CLIENT_SECRET: secrets.client,
  GITHUB_APP_SLUG: "contribfolio-test",
  SESSION_SECRET: secrets.session,
};
export const config = getAuthConfig(env);
export const sentinel = /sentinel/;

export const json = (body, init) => Response.json(body, init);

/** Keeps cookies between requests, as one browser would. */
export function createBrowser(site = origin) {
  const cookies = new Map();
  return {
    cookies,
    request(path, { headers, ...init } = {}) {
      return new Request(new URL(path, site), {
        ...init,
        headers: {
          ...(init.method === "POST" && { "Sec-Fetch-Site": "same-origin" }),
          Cookie: [...cookies]
            .map(([name, value]) => `${name}=${value}`)
            .join("; "),
          ...headers,
        },
      });
    },
    receive(response) {
      for (const cookie of response.headers.getSetCookie()) {
        const [pair, ...attributes] = cookie.split("; ");
        const at = pair.indexOf("=");
        if (attributes.some((item) => /^max-age=0$/i.test(item)))
          cookies.delete(pair.slice(0, at));
        else cookies.set(pair.slice(0, at), pair.slice(at + 1));
      }
      return response;
    },
  };
}

const installation = {
  id: 1,
  suspended_at: null,
  repository_selection: "all",
  permissions: { metadata: "read", pull_requests: "read" },
};

/** A public profile page, reduced to the parts of GitHub's markup we read. */
export function profilePage(badges, { userId = 42 } = {}) {
  const cards = Object.entries(badges).map(
    ([id, variant]) =>
      `<a href="/KiimyJun?achievement=${id}&amp;tab=achievements"><img src="https://github.githubassets.com/assets/${id}-${variant}-579438a20e01.png" alt="Achievement: ${id}" class="achievement-badge-sidebar"></a>`,
  );
  return `<!DOCTYPE html><html><head><meta name="octolytics-dimension-user_id" content="${userId}"></head><body><img src="https://avatars.githubusercontent.com/u/${userId}" alt="avatar-sentinel">${cards.join("")}${cards.join("")}</body></html>`;
}

/**
 * Stands in for github.com and api.github.com, and records every request. Any
 * route can be replaced to test how a failure is handled.
 */
export function createGitHub({
  user = { id: 42, login: "KiimyJun" },
  counts = { public: 24, private: 48 },
  installations = [installation],
  routes = {},
} = {}) {
  const calls = [];
  const search = (visibility) => () =>
    json({
      total_count: counts[visibility],
      incomplete_results: false,
      items: [{ title: "private-title-sentinel", body: "body-sentinel" }],
    });
  const handlers = {
    token: () =>
      json({
        access_token: secrets.token,
        expires_in: 28_800,
        refresh_token: secrets.refresh,
        refresh_token_expires_in: 15_897_600,
        token_type: "bearer",
        scope: "",
      }),
    user: () => json(user),
    installations: () =>
      json({ total_count: installations.length, installations }),
    public: search("public"),
    private: search("private"),
    revoke: () => new Response(null, { status: 204 }),
    profile: () => new Response("Not Found", { status: 404 }),
    ...routes,
  };
  async function fetcher(input, init) {
    const url = new URL(input);
    const q = url.searchParams.get("q");
    const name =
      url.pathname === "/login/oauth/access_token"
        ? "token"
        : url.pathname.startsWith("/applications/")
          ? "revoke"
          : url.host === "github.com"
            ? "profile"
            : url.pathname === "/user/installations"
              ? "installations"
              : url.pathname === "/search/issues"
                ? q.includes("is:private")
                  ? "private"
                  : "public"
                : url.pathname === "/search/commits"
                  ? "commit-search"
                  : /^\/repos\/.+\/pulls\/\d+\/commits$/.test(url.pathname)
                    ? "pull-commits"
                    : /^\/repos\/.+\/commits\/\w+\/pulls$/.test(url.pathname)
                      ? "commit-pulls"
                      : url.pathname.slice(1);
    const call = {
      name,
      url,
      q,
      method: init.method ?? "GET",
      cache: init.cache,
      headers: new Headers(init.headers),
      authorization: new Headers(init.headers).get("authorization"),
      body: init.body ? String(init.body) : null,
    };
    calls.push(call);
    const response = await handlers[name](call);
    Object.defineProperty(response, "url", { value: url.href });
    return response;
  }
  return {
    calls,
    fetcher,
    named: (name) => calls.filter((c) => c.name === name),
  };
}

export { installation };

export async function startLogin(browser, user) {
  const response = browser.receive(
    await createLoginResponse(
      browser.request("/api/auth/login", {
        method: "POST",
        body: new URLSearchParams(user ? { user } : {}),
      }),
      config,
    ),
  );
  return { response, authorize: new URL(response.headers.get("location")) };
}

export async function finishLogin(browser, github, query) {
  return browser.receive(
    await createCallbackResponse(
      browser.request(`/api/auth/callback?${new URLSearchParams(query)}`),
      config,
      github.fetcher,
    ),
  );
}

export async function signIn(browser, github, user) {
  const { authorize } = await startLogin(browser, user);
  return finishLogin(browser, github, {
    code: "one-time-code",
    state: authorize.searchParams.get("state"),
    iss: "https://github.com/login/oauth",
  });
}
