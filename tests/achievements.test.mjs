import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { ACHIEVEMENTS } from "../src/lib/achievements/definitions.ts";
import { achievementProgress } from "../src/lib/achievements/progress.ts";
import {
  createSessionStore,
  isOwnProfile,
} from "../src/lib/client/session-store.ts";
import { createAchievementsResponse } from "../src/lib/server/github/achievement-service.ts";
import { createRequestLimit } from "../src/lib/server/request-limit.ts";
import {
  config,
  createBrowser,
  createGitHub,
  installation,
  json,
  secrets,
  sentinel,
  signIn,
} from "./auth-fixtures.mjs";

const unlimited = () => null;
const pullShark = (count) =>
  achievementProgress(ACHIEVEMENTS["pull-shark"], count);

async function request(options, { path = "/api/me/achievements" } = {}) {
  const browser = createBrowser();
  await signIn(browser, createGitHub());
  const github = createGitHub(options);
  const response = browser.receive(
    await createAchievementsResponse(
      browser.request(path),
      config,
      unlimited,
      github.fetcher,
    ),
  );
  return { browser, github, response, body: await response.json() };
}

const fails =
  (status, headers = {}, message = "failure-sentinel") =>
  () =>
    json({ message }, { status, headers });

test("Pull Shark tiers change exactly at their thresholds", () => {
  const cases = [
    [0, "Locked", "Base", 2, 0],
    [1, "Locked", "Base", 1, 50],
    [2, "Base", "Bronze", 14, 12.5],
    [15, "Base", "Bronze", 1, 93.75],
    [16, "Bronze", "Silver", 112, 12.5],
    [127, "Bronze", "Silver", 1, 99.21],
    [128, "Silver", "Gold", 896, 12.5],
    [1023, "Silver", "Gold", 1, 99.9],
  ];
  for (const [count, tier, next, remaining, percent] of cases) {
    const progress = pullShark(count);
    assert.equal(progress.tier, tier, `${count}`);
    assert.equal(progress.next.tier, next);
    assert.equal(progress.next.remaining, remaining);
    assert.equal(progress.percent, percent);
  }
  for (const count of [1024, 5000])
    assert.deepEqual(pullShark(count), {
      count,
      tier: "Gold",
      next: null,
      percent: 100,
    });
});

test("72 merged PRs are Bronze, 56 short of Silver, at 56.25%", async () => {
  const { response, body, github } = await request();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("vary"), "Cookie");
  assert.deepEqual(body, {
    userId: 42,
    selectedRepositoriesOnly: false,
    achievements: [
      {
        id: "pull-shark",
        badge: { status: "not_shown" },
        estimate: {
          count: 72,
          raised: false,
          minimum: false,
          next: { tier: "Silver", threshold: 128, remaining: 56 },
          percent: 56.25,
        },
        sources: {
          public: { status: "complete", count: 24 },
          private: { status: "complete", count: 48 },
        },
        progress: {
          count: 72,
          tier: "Bronze",
          next: { tier: "Silver", threshold: 128, remaining: 56 },
          percent: 56.25,
        },
        partial: false,
      },
    ],
    fetchedAt: body.fetchedAt,
  });
  // Own repositories are included: nothing narrows the search to other owners.
  assert.deepEqual(
    [...github.named("public"), ...github.named("private")].map((c) => c.q),
    [
      "author:KiimyJun is:pr is:merged is:public",
      "author:KiimyJun is:pr is:merged is:private",
    ],
  );
});

test("counts beyond 200 take one search each and keep nothing about the PRs", async () => {
  const { body, github } = await request({
    counts: { public: 350, private: 900 },
  });
  assert.equal(body.achievements[0].progress.count, 1250);
  assert.equal(body.achievements[0].progress.tier, "Gold");
  for (const name of ["public", "private"]) {
    assert.equal(github.named(name).length, 1);
    assert.equal(github.named(name)[0].url.searchParams.get("per_page"), "1");
  }
  assert.doesNotMatch(JSON.stringify(body), sentinel);
});

test("requests use the signed-in user's token, uncached, and never the server token", async (t) => {
  const previous = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = secrets.server;
  t.after(() => {
    if (previous === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = previous;
  });
  const { github } = await request();
  assert.equal(github.calls.length, 5);
  for (const call of github.calls) {
    // The public profile page is read anonymously.
    if (call.name === "profile") assert.equal(call.authorization, null);
    else assert.match(call.authorization, new RegExp(`${secrets.token}$`));
    assert.equal(call.cache, "no-store");
    assert.equal(call.method, "GET");
  }
});

test("unauthenticated requests get 401 without contacting GitHub", async () => {
  const github = createGitHub();
  const browser = createBrowser();
  for (const settings of [config, null]) {
    const response = await createAchievementsResponse(
      browser.request("/api/me/achievements", {
        headers: { Authorization: `Bearer ${secrets.token}` },
      }),
      settings,
      assert.fail,
      github.fetcher,
    );
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal((await response.json()).error.code, "UNAUTHENTICATED");
  }
  assert.equal(github.calls.length, 0);
});

test("the target account comes from the session, whatever the request asks for", async () => {
  const { body, github } = await request(undefined, {
    path: "/api/me/achievements?username=torvalds&userId=1024025&user=torvalds",
  });
  assert.equal(body.userId, 42);
  for (const { url } of github.calls)
    assert.doesNotMatch(url.href, /torvalds|1024025/);
});

test("a renamed account is still recognized by its ID, another ID is not", async () => {
  const renamed = await request({ user: { id: 42, login: "new-name" } });
  assert.equal(renamed.response.status, 200);
  assert.match(renamed.github.named("public")[0].q, /^author:new-name /);
  const other = await request({ user: { id: 43, login: "KiimyJun" } });
  assert.equal(other.response.status, 401);
  assert.equal(other.github.named("public").length, 0);
  assert.equal(other.browser.cookies.size, 0);
});

test("expired tokens and revoked authorizations end the session", async () => {
  for (const name of ["user", "installations", "public", "private"]) {
    const { response, body, browser } = await request({
      routes: { [name]: fails(401) },
    });
    assert.equal(response.status, 401, name);
    assert.equal(body.error.code, "SESSION_EXPIRED");
    assert.equal(browser.cookies.size, 0);
  }
});

test("a missing installation or permission is reported, not counted as zero", async () => {
  const cases = [
    [[], "not_installed"],
    [
      [{ ...installation, suspended_at: "2026-12-01T00:00:00Z" }],
      "not_installed",
    ],
    [[{ ...installation, permissions: { metadata: "read" } }], "not_permitted"],
  ];
  for (const [installations, reason] of cases) {
    const { body, github } = await request({ installations });
    const [result] = body.achievements;
    assert.deepEqual(result.sources.private, { status: "unavailable", reason });
    assert.equal(result.progress.count, 24);
    assert.equal(result.partial, false);
    assert.equal(github.named("private").length, 0);
  }
  const zero = await request({ counts: { public: 0, private: 0 } });
  assert.deepEqual(zero.body.achievements[0].sources, {
    public: { status: "complete", count: 0 },
    private: { status: "complete", count: 0 },
  });
});

test("limited repository access is disclosed", async () => {
  const { body } = await request({
    installations: [
      installation,
      { ...installation, id: 2, repository_selection: "selected" },
    ],
  });
  assert.equal(body.selectedRepositoriesOnly, true);
});

test("one failed or incomplete lookup marks the total as partial", async () => {
  const limited = { "x-ratelimit-remaining": "0", "retry-after": "30" };
  const cases = [
    [{ private: fails(500) }, "private", "failed", 24],
    [{ private: fails(422) }, "private", "failed", 24],
    [{ private: fails(403, limited) }, "private", "rate_limited", 24],
    [{ installations: fails(502) }, "private", "failed", 24],
    [{ public: fails(500) }, "public", "failed", 48],
    [{ public: () => json({ total_count: null }) }, "public", "failed", 48],
  ];
  for (const [routes, side, reason, count] of cases) {
    const { response, body } = await request({ routes });
    const [result] = body.achievements;
    assert.equal(response.status, 200);
    assert.deepEqual(result.sources[side], { status: "unavailable", reason });
    assert.equal(result.partial, true);
    assert.equal(result.progress.count, count);
    assert.doesNotMatch(JSON.stringify(body), sentinel);
  }
  const found = (extra, headers) => () =>
    json({ total_count: 48, incomplete_results: false, ...extra }, { headers });
  for (const privateRoute of [
    found({ incomplete_results: true }),
    found({}, { "X-GitHub-SSO": "partial-results; organizations=1" }),
  ]) {
    const { body } = await request({ routes: { private: privateRoute } });
    const [result] = body.achievements;
    assert.deepEqual(result.sources.private, {
      status: "incomplete",
      count: 48,
    });
    assert.equal(result.partial, true);
  }
});

test("when nothing could be counted the request fails instead of showing zero", async () => {
  const limited = fails(403, {
    "x-ratelimit-remaining": "0",
    "retry-after": "30",
  });
  const rate = await request({ routes: { public: limited, private: limited } });
  assert.equal(rate.response.status, 429);
  assert.equal(rate.response.headers.get("retry-after"), "30");
  assert.equal(rate.body.error.code, "GITHUB_RATE_LIMITED");
  assert.notEqual(rate.browser.cookies.size, 0);
  const down = await request({
    installations: [],
    routes: { public: fails(503) },
  });
  assert.equal(down.response.status, 502);
  assert.doesNotMatch(JSON.stringify(down.body), sentinel);
  const user = await request({ routes: { user: fails(500) } });
  assert.equal(user.response.status, 502);
});

test("repeated requests are limited per account before reaching GitHub", async () => {
  const take = createRequestLimit(2, 60_000);
  assert.equal(take(1, 0), null);
  assert.equal(take(1, 10_000), null);
  assert.equal(take(1, 20_000), 40);
  assert.equal(take(2, 20_000), null);
  assert.equal(take(1, 60_000), null);

  const browser = createBrowser();
  await signIn(browser, createGitHub());
  const github = createGitHub();
  const response = await createAchievementsResponse(
    browser.request("/api/me/achievements"),
    config,
    (userId) => (userId === 42 ? 17 : null),
    github.fetcher,
  );
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "17");
  assert.equal(github.calls.length, 0);
});

test("nothing personal or secret is written to the logs", async (t) => {
  const logs = ["log", "warn", "error", "info", "debug"].map((method) =>
    t.mock.method(console, method, () => {}),
  );
  await request();
  await request({ routes: { user: fails(401) } });
  await request({ routes: { public: fails(500), private: fails(500) } });
  for (const log of logs) assert.equal(log.mock.callCount(), 0);
});

test("public APIs, cards and the README action never touch the login code", async () => {
  const root = join(import.meta.dirname, "..");
  const files = (await readdir(join(root, "src"), { recursive: true }))
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => join("src", file));
  const imports = new Map();
  for (const file of files) {
    const source = await readFile(join(root, file), "utf8");
    imports.set(
      file,
      [...source.matchAll(/from "@\/([^"]+)"/g)].flatMap(([, path]) =>
        [`src/${path}.ts`, `src/${path}.tsx`].filter((x) => files.includes(x)),
      ),
    );
  }
  function reachable(file, seen = new Set()) {
    if (!seen.has(file)) {
      seen.add(file);
      for (const next of imports.get(file)) reachable(next, seen);
    }
    return seen;
  }
  const entries = files.filter((file) =>
    /^src\/(app\/api\/github|lib\/github)\//.test(file),
  );
  assert.ok(entries.length > 10);
  for (const entry of entries)
    for (const file of reachable(entry))
      assert.doesNotMatch(file, /auth|achievement|session/, entry);
  const service = files.find((file) => file.endsWith("achievement-service.ts"));
  assert.ok([...reachable(service)].some((file) => /auth\//.test(file)));
  for (const file of reachable(service))
    assert.doesNotMatch(file, /github\/client\.ts|server\/env\.ts/);
});

const alice = {
  user: { id: 1, login: "alice", avatarUrl: "" },
  installUrl: "https://github.com/apps/x/installations/new",
};
const bob = { ...alice, user: { id: 2, login: "bob", avatarUrl: "" } };

/** Tabs of one browser: they share a server session and a channel. */
function createTabs(count, initial) {
  const server = { session: initial, online: true, hold: null };
  const channels = [];
  const tabs = Array.from({ length: count }, () => {
    const channel = {
      onmessage: null,
      postMessage(data) {
        for (const other of channels)
          if (other !== channel) other.onmessage?.({ data });
      },
    };
    channels.push(channel);
    return createSessionStore(async (url) => {
      await server.hold;
      if (!server.online) throw new TypeError("Failed to fetch");
      if (url === "/api/auth/logout") {
        if (server.logoutStatus) return json({}, { status: 500 });
        server.session = null;
        return new Response(null, { status: 204 });
      }
      return json({ session: server.session });
    }, channel);
  });
  return { server, tabs };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test("progress is shown only on the signed-in account's own profile", async () => {
  const { tabs } = createTabs(1, alice);
  const [tab] = tabs;
  assert.equal(isOwnProfile(tab.getState(), { id: 1 }), false);
  await tab.reload();
  assert.equal(isOwnProfile(tab.getState(), { id: 1 }), true);
  assert.equal(
    isOwnProfile(tab.getState(), { id: 2, username: "alice" }),
    false,
  );
  assert.equal(isOwnProfile(tab.getState(), null), false);
  const signedOut = createTabs(1, null).tabs[0];
  await signedOut.reload();
  assert.equal(isOwnProfile(signedOut.getState(), { id: 1 }), false);
});

test("logging out hides personal data immediately, then in every tab", async () => {
  const { server, tabs } = createTabs(2, alice);
  await Promise.all(tabs.map((tab) => tab.reload()));
  let release;
  server.hold = new Promise((resolve) => (release = resolve));
  const done = tabs[0].logout();
  assert.equal(tabs[0].getState().user, null);
  release();
  assert.equal(await done, true);
  assert.equal(tabs[1].getState().user, null);
  await settle();
  for (const tab of tabs)
    assert.deepEqual(
      [tab.getState().status, tab.getState().user],
      ["ready", null],
    );
});

test("a failed logout says so and shows who is still signed in", async () => {
  const { server, tabs } = createTabs(1, alice);
  const [tab] = tabs;
  await tab.reload();
  server.logoutStatus = 500;
  assert.equal(await tab.logout(), false);
  assert.equal(tab.getState().user.id, 1);
  server.online = false;
  assert.equal(await tab.logout(), false);
  assert.equal(tab.getState().user, null);
});

test("switching accounts in one tab replaces the account in the others", async () => {
  const { server, tabs } = createTabs(2, alice);
  await Promise.all(tabs.map((tab) => tab.reload()));
  server.session = bob;
  const seen = [];
  tabs[1].subscribe(() => seen.push(tabs[1].getState().user?.id ?? null));
  await tabs[0].reload();
  assert.equal(isOwnProfile(tabs[1].getState(), { id: 1 }), false);
  await settle();
  assert.deepEqual(seen, [null, 2]);
  assert.deepEqual(
    tabs.map((tab) => tab.getState().user.id),
    [2, 2],
  );
});

test("a late session answer cannot undo a logout", async () => {
  const { server, tabs } = createTabs(1, alice);
  const [tab] = tabs;
  let release;
  server.hold = new Promise((resolve) => (release = resolve));
  const loading = tab.reload();
  const done = tab.logout();
  release();
  await Promise.all([loading, done]);
  assert.equal(tab.getState().user, null);
});

test("an expired login removes the data and remembers whose it was", async () => {
  const { server, tabs } = createTabs(2, alice);
  await Promise.all(tabs.map((tab) => tab.reload()));
  server.session = null;
  tabs[0].expire();
  assert.equal(tabs[0].getState().user, null);
  assert.equal(tabs[0].getState().expiredUserId, 1);
  await settle();
  assert.equal(tabs[1].getState().user, null);
  assert.equal(tabs[0].getState().expiredUserId, 1);
});
