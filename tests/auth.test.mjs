import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { getAuthConfig } from "../src/lib/server/auth/config.ts";
import {
  createLoginResponse,
  createLogoutResponse,
  createSessionResponse,
  createSetupResponse,
} from "../src/lib/server/auth/auth-service.ts";
import {
  config,
  createBrowser,
  createGitHub,
  env,
  finishLogin,
  json,
  secrets,
  sentinel,
  signIn,
  startLogin,
} from "./auth-fixtures.mjs";

const location = (response) => response.headers.get("location");
const session = async (browser) =>
  (await createSessionResponse(browser.request("/api/auth/session"), config))
    .json()
    .then((body) => body.session);
const cookiesOf = (response) => response.headers.getSetCookie();

function assertPrivate(response) {
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("vary"), "Cookie");
}

test("login stays off until every GitHub App setting is present and usable", () => {
  assert.equal(
    config.installUrl,
    "https://github.com/apps/contribfolio-test/installations/new",
  );
  for (const name of Object.keys(env)) {
    assert.equal(getAuthConfig({ ...env, [name]: undefined }), null);
    assert.equal(getAuthConfig({ ...env, [name]: " " }), null);
  }
  assert.equal(getAuthConfig({ ...env, SESSION_SECRET: "too-short" }), null);
  assert.equal(getAuthConfig({ ...env, GITHUB_APP_SLUG: "a/../b" }), null);
  assert.equal(getAuthConfig({ GITHUB_TOKEN: secrets.server }), null);
});

test("without settings the login routes answer without cookies or errors", async () => {
  const browser = createBrowser();
  const login = await createLoginResponse(
    browser.request("/api/auth/login", { method: "POST" }),
    null,
  );
  assert.equal(login.status, 503);
  const current = await createSessionResponse(browser.request("/"), null);
  assert.deepEqual(await current.json(), { session: null });
  const logout = await createLogoutResponse(
    browser.request("/", { method: "POST" }),
    null,
    assert.fail,
  );
  assert.equal(logout.status, 204);
  for (const response of [login, current, logout])
    assert.deepEqual(cookiesOf(response), []);
});

test("login sends state and an S256 challenge, and keeps the verifier in a locked-down cookie", async () => {
  const browser = createBrowser();
  const { response, authorize } = await startLogin(browser, "KiimyJun");
  assert.equal(response.status, 303);
  assertPrivate(response);
  assert.equal(
    authorize.origin + authorize.pathname,
    "https://github.com/login/oauth/authorize",
  );
  const query = Object.fromEntries(authorize.searchParams);
  assert.deepEqual(Object.keys(query).sort(), [
    "client_id",
    "code_challenge",
    "code_challenge_method",
    "prompt",
    "redirect_uri",
    "state",
  ]);
  assert.equal(
    query.redirect_uri,
    "https://contribfolio.example/api/auth/callback",
  );
  assert.equal(query.code_challenge_method, "S256");
  assert.ok(query.state.length >= 43);
  const [cookie] = cookiesOf(response);
  assert.match(cookie, /^__Host-contribfolio-login=/);
  for (const attribute of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"])
    assert.ok(cookie.includes(attribute), attribute);
  assert.doesNotMatch(cookie, new RegExp(query.state));

  const github = createGitHub();
  await finishLogin(browser, github, { code: "c", state: query.state });
  const [exchange] = github.named("token");
  const body = new URLSearchParams(exchange.body);
  assert.equal(
    createHash("sha256").update(body.get("code_verifier")).digest("base64url"),
    query.code_challenge,
  );
  assert.equal(body.get("redirect_uri"), query.redirect_uri);
});

test("local development uses cookies that work without HTTPS", async () => {
  const { response } = await startLogin(createBrowser("http://localhost:3000"));
  const [cookie] = cookiesOf(response);
  assert.match(cookie, /^contribfolio-login=/);
  assert.doesNotMatch(cookie, /Secure/);
  assert.match(cookie, /HttpOnly/);
});

test("signing in returns to the searched dashboard and never shows the token", async () => {
  const browser = createBrowser();
  const github = createGitHub();
  const response = await signIn(browser, github, "torvalds");
  assert.equal(response.status, 303);
  assert.equal(location(response), "/?user=torvalds");
  assertPrivate(response);
  assert.deepEqual(
    [...browser.cookies.keys()],
    ["__Host-contribfolio-session"],
  );
  assert.deepEqual(await session(browser), {
    user: {
      id: 42,
      login: "KiimyJun",
      avatarUrl: "https://avatars.githubusercontent.com/u/42?v=4&s=192",
    },
    installUrl: config.installUrl,
  });
  const visible = JSON.stringify([
    [...response.headers],
    await session(browser),
  ]);
  assert.doesNotMatch(visible, sentinel);
  const own = await signIn(createBrowser(), createGitHub());
  assert.equal(location(own), "/?user=KiimyJun");
});

test("the return address cannot leave the site", async () => {
  for (const user of [
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "a&auth=x",
    "x".repeat(200),
  ]) {
    const response = await signIn(createBrowser(), createGitHub(), user);
    assert.equal(location(response), "/?user=KiimyJun", user);
  }
});

test("callbacks that this browser did not start are refused before any token request", async () => {
  const github = createGitHub();
  const stranger = createBrowser();
  const { authorize } = await startLogin(createBrowser(), "kiimyjun");
  const state = authorize.searchParams.get("state");
  const forged = await finishLogin(stranger, github, { code: "c", state });
  assert.equal(location(forged), "/?auth=failed");

  const cases = [
    () => ({ code: "c", state: "wrong" }),
    () => ({ code: "c" }),
    (valid) => ({ state: valid }),
    (valid) => ({ code: "c", state: valid, iss: "https://evil.example" }),
  ];
  for (const query of cases) {
    const browser = createBrowser();
    const login = await startLogin(browser, "kiimyjun");
    const response = await finishLogin(
      browser,
      github,
      query(login.authorize.searchParams.get("state")),
    );
    assert.equal(location(response), "/?user=kiimyjun&auth=failed");
    assert.equal(browser.cookies.size, 0);
  }
  assert.equal(github.calls.length, 0);
});

test("a login attempt works once", async () => {
  const browser = createBrowser();
  const { authorize } = await startLogin(browser);
  const query = { code: "c", state: authorize.searchParams.get("state") };
  assert.equal(
    location(await finishLogin(browser, createGitHub(), query)),
    "/?user=KiimyJun",
  );
  const github = createGitHub();
  assert.equal(
    location(await finishLogin(browser, github, query)),
    "/?auth=failed",
  );
  assert.equal(github.calls.length, 0);
});

test("a declined or failed login leaves no session", async () => {
  const declined = createBrowser();
  const { authorize } = await startLogin(declined, "kiimyjun");
  const response = await finishLogin(declined, createGitHub(), {
    error: "access_denied",
    state: authorize.searchParams.get("state"),
  });
  assert.equal(location(response), "/?user=kiimyjun&auth=denied");
  assert.equal(declined.cookies.size, 0);

  for (const routes of [
    // GitHub reports a bad code with status 200.
    { token: () => json({ error: "bad_verification_code" }) },
    { token: () => json({}, { status: 500 }) },
    { user: () => json({ message: "Bad credentials" }, { status: 401 }) },
  ]) {
    const browser = createBrowser();
    const failed = await signIn(browser, createGitHub({ routes }), "kiimyjun");
    assert.equal(location(failed), "/?user=kiimyjun&auth=failed");
    assert.equal(browser.cookies.size, 0);
  }
});

test("other sites cannot start a login or a logout", async () => {
  const browser = createBrowser();
  await signIn(browser, createGitHub());
  for (const headers of [
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
    { "Sec-Fetch-Site": "", Origin: "https://evil.example" },
    { "Sec-Fetch-Site": "", Origin: "null" },
    { "Sec-Fetch-Site": "" },
  ]) {
    const request = () => browser.request("/", { method: "POST", headers });
    const responses = [
      await createLoginResponse(request(), config),
      await createLogoutResponse(request(), config, assert.fail),
    ];
    for (const response of responses) {
      assert.equal(response.status, 403);
      assert.deepEqual(cookiesOf(response), []);
    }
  }
  const older = await createLoginResponse(
    browser.request("/", {
      method: "POST",
      headers: { "Sec-Fetch-Site": "", Origin: "https://contribfolio.example" },
    }),
    config,
  );
  assert.equal(older.status, 303);
});

test("logging out clears the cookie at once and then revokes the token at GitHub", async () => {
  const browser = createBrowser();
  const github = createGitHub();
  await signIn(browser, github);
  const deferred = [];
  const response = browser.receive(
    await createLogoutResponse(
      browser.request("/api/auth/logout", { method: "POST" }),
      config,
      (task) => deferred.push(task),
      github.fetcher,
    ),
  );
  assert.equal(response.status, 204);
  assertPrivate(response);
  assert.equal(browser.cookies.size, 0);
  assert.equal(await session(browser), null);
  assert.equal(github.named("revoke").length, 0);
  await deferred[0]();
  const [revoke] = github.named("revoke");
  assert.equal(revoke.method, "DELETE");
  assert.deepEqual(JSON.parse(revoke.body), { access_token: secrets.token });
});

test("tampered, foreign and expired session cookies are signed out", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const browser = createBrowser();
  await signIn(browser, createGitHub());
  const [[name, value]] = browser.cookies;
  browser.cookies.set(name, `${value.slice(0, -4)}AAAA`);
  assert.equal(await session(browser), null);
  browser.cookies.set(name, "not-a-seal");
  assert.equal(await session(browser), null);
  browser.cookies.set(name, value);
  assert.notEqual(await session(browser), null);
  const other = getAuthConfig({ ...env, SESSION_SECRET: "x".repeat(32) });
  const response = await createSessionResponse(browser.request("/"), other);
  assert.deepEqual(await response.json(), { session: null });
  t.mock.timers.tick(8 * 60 * 60 * 1000);
  assert.equal(await session(browser), null);
});

test("a session never outlives its token", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const browser = createBrowser();
  const token = () =>
    json({ access_token: secrets.token, token_type: "bearer", expires_in: 60 });
  await signIn(browser, createGitHub({ routes: { token } }));
  assert.notEqual(await session(browser), null);
  t.mock.timers.tick(61_000);
  assert.equal(await session(browser), null);
});

test("returning from the app installation ignores GitHub's forgeable parameters", async () => {
  const path =
    "/api/auth/setup?installation_id=1&user=evil&next=//evil.example";
  const browser = createBrowser();
  const signedOut = await createSetupResponse(browser.request(path), config);
  assert.equal(location(signedOut), "/");
  await signIn(browser, createGitHub());
  const signedIn = await createSetupResponse(browser.request(path), config);
  assert.equal(location(signedIn), "/?user=KiimyJun");
});
