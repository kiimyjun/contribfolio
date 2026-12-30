import assert from "node:assert/strict";
import { test } from "node:test";
import { ACHIEVEMENTS } from "../src/lib/achievements/definitions.ts";
import {
  achievementProgress,
  estimateFromBadge,
} from "../src/lib/achievements/progress.ts";
import { createAchievementsResponse } from "../src/lib/server/github/achievement-service.ts";
import { parsePublicBadge } from "../src/lib/server/github/public-badges.ts";
import {
  config,
  createBrowser,
  createGitHub,
  installation,
  json,
  profilePage,
  secrets,
  sentinel,
  signIn,
} from "./auth-fixtures.mjs";

const html = (page, init) => () =>
  new Response(page, { headers: { "Content-Type": "text/html" }, ...init });
const noCommits = () =>
  json({ total_count: 0, incomplete_results: false, items: [] });

/** Asks for one badge from a GitHub whose API finds the given counts. */
async function request(id, { counts, badges, profile, routes, ...rest } = {}) {
  const browser = createBrowser();
  await signIn(browser, createGitHub());
  const github = createGitHub({
    ...rest,
    counts,
    routes: {
      ...(id === "pair-extraordinaire" && {
        public: noCommits,
        private: noCommits,
        "commit-search": noCommits,
      }),
      profile: profile ?? html(profilePage(badges ?? {})),
      ...routes,
    },
  });
  const response = await createAchievementsResponse(
    browser.request(`/api/me/achievements?achievement=${id}`),
    config,
    () => null,
    github.fetcher,
  );
  const body = await response.json();
  return { github, response, body, result: body.achievements?.[0] };
}

const estimate = (id, count, tier, countIsMinimum = false) =>
  estimateFromBadge(
    ACHIEVEMENTS[id],
    achievementProgress(ACHIEVEMENTS[id], count),
    tier,
    countIsMinimum,
  );

test("a Base badge with nothing found by the API is at least 1, not locked", async () => {
  const { result } = await request("pair-extraordinaire", {
    badges: { "pair-extraordinaire": "default", "pull-shark": "bronze" },
  });
  assert.deepEqual(result.badge, { status: "earned", tier: "Base" });
  assert.deepEqual(result.estimate, {
    count: 1,
    raised: true,
    minimum: true,
    next: { tier: "Bronze", threshold: 10, remaining: 9 },
    percent: 10,
  });
  // What the API found is kept as it was.
  assert.deepEqual(result.sources, {
    public: { status: "complete", count: 0 },
    private: { status: "complete", count: 0 },
  });
  assert.equal(result.progress.count, 0);
  assert.equal(result.progress.tier, "Locked");
});

test("both badges use the tier on the profile the same way", async () => {
  const { result } = await request("pull-shark", {
    counts: { public: 3, private: 2 },
    badges: { "pair-extraordinaire": "gold", "pull-shark": "bronze" },
  });
  assert.deepEqual(result.badge, { status: "earned", tier: "Bronze" });
  assert.deepEqual(result.estimate, {
    count: 16,
    raised: true,
    minimum: true,
    next: { tier: "Silver", threshold: 128, remaining: 112 },
    percent: 12.5,
  });
  assert.equal(result.progress.count, 5);
});

test("every tier raises a lower count to its threshold and never adds to it", () => {
  for (const [id, { tiers }] of Object.entries(ACHIEVEMENTS))
    for (const { tier, threshold } of tiers)
      for (const [counted, count, raised] of [
        [0, threshold, true],
        [threshold - 1, threshold, true],
        [threshold, threshold, false],
        [threshold + 1, threshold + 1, false],
      ]) {
        const result = estimate(id, counted, tier);
        const name = `${id} ${tier} ${counted}`;
        assert.equal(result.count, count, name);
        assert.equal(result.raised, raised, name);
        assert.equal(result.minimum, raised, name);
        const next = tiers.find((item) => item.threshold > threshold);
        assert.equal(result.next?.tier, next?.tier, name);
        if (next)
          assert.equal(
            result.next.remaining,
            Math.max(next.threshold - count, 0),
          );
        else assert.equal(result.percent, 100);
      }
});

test("a count above the badge does not promote the badge", async () => {
  const { result } = await request("pull-shark", {
    counts: { public: 100, private: 60 },
    badges: { "pull-shark": "bronze" },
  });
  assert.deepEqual(result.badge, { status: "earned", tier: "Bronze" });
  assert.deepEqual(result.estimate, {
    count: 160,
    raised: false,
    minimum: false,
    next: { tier: "Silver", threshold: 128, remaining: 0 },
    percent: 100,
  });
  assert.equal(result.progress.tier, "Silver");
  assert.equal(estimate("pair-extraordinaire", 14, "Base").next.tier, "Bronze");
});

test("a badge that is not shown is never reported as not earned", async () => {
  const cases = [
    ["another badge is shown", html(profilePage({ yolo: "default" }))],
    ["no such page", html("Not Found", { status: 404 })],
  ];
  for (const [name, profile] of cases) {
    const { result } = await request("pull-shark", {
      counts: { public: 20, private: 0 },
      profile,
    });
    assert.deepEqual(result.badge, { status: "not_shown" }, name);
    assert.equal(result.estimate.count, 20);
    assert.equal(result.estimate.raised, false);
    assert.equal(result.estimate.next.tier, "Silver");
  }
});

test("the badge is still shown when nothing could be counted", async () => {
  const limited = () =>
    json(
      { message: "secondary rate limit" },
      { status: 403, headers: { "retry-after": "60" } },
    );
  const routes = {
    public: limited,
    private: limited,
    "commit-search": limited,
  };
  for (const [id, count, next] of [
    ["pair-extraordinaire", 1, "Bronze"],
    ["pull-shark", 2, "Bronze"],
  ]) {
    const { response, result } = await request(id, {
      badges: { [id]: "default" },
      routes,
    });
    assert.equal(response.status, 200, id);
    assert.deepEqual(result.badge, { status: "earned", tier: "Base" });
    assert.equal(result.estimate.count, count);
    assert.equal(result.estimate.minimum, true);
    assert.equal(result.estimate.next.tier, next);
    assert.equal(result.partial, true);
    // A failed count is still not a zero.
    for (const side of ["public", "private"])
      assert.deepEqual(result.sources[side], {
        status: "unavailable",
        reason: "rate_limited",
      });
    const unknown = await request(id, { routes });
    assert.equal(unknown.response.status, 429, id);
  }
  const ended = await request("pull-shark", {
    badges: { "pull-shark": "bronze" },
    routes: { public: () => json({}, { status: 401 }) },
  });
  assert.equal(ended.response.status, 401);
});

test("a profile that cannot be read leaves the API numbers working", async () => {
  const cases = {
    "rate limited": html("", { status: 429 }),
    "server error": html("failure-sentinel", { status: 503 }),
    offline: () => {
      throw new TypeError("fetch failed");
    },
    "someone else's page": html(
      profilePage({ "pull-shark": "gold" }, { userId: 43 }),
    ),
    "no badges in the markup": html(profilePage({})),
    "an unknown tier": html(profilePage({ "pull-shark": "platinum" })),
    "a sign-in page": html("<title>Sign in to GitHub</title>"),
  };
  for (const [name, profile] of Object.entries(cases)) {
    const { response, body, result } = await request("pull-shark", { profile });
    assert.equal(response.status, 200, name);
    assert.deepEqual(result.badge, { status: "unavailable" }, name);
    assert.equal(result.estimate.count, 72);
    assert.equal(result.partial, false);
    assert.doesNotMatch(JSON.stringify(body), sentinel);
  }
});

test("the picture of each tier is recognized, and conflicting ones are not", () => {
  const tiers = {
    default: "Base",
    bronze: "Bronze",
    silver: "Silver",
    gold: "Gold",
  };
  for (const [variant, tier] of Object.entries(tiers))
    for (const id of Object.keys(ACHIEVEMENTS))
      assert.deepEqual(
        parsePublicBadge(profilePage({ [id]: variant }), 42, id),
        {
          status: "earned",
          tier,
        },
      );
  const conflicting =
    profilePage({ "pull-shark": "bronze" }) +
    profilePage({ "pull-shark": "gold" });
  assert.equal(parsePublicBadge(conflicting, 42, "pull-shark"), null);
});

test("a count that can fall short is marked as a minimum", async () => {
  const badges = { "pull-shark": "bronze" };
  const minimum = async (options) =>
    (await request("pull-shark", { badges, ...options })).result.estimate
      .minimum;
  assert.equal(await minimum(), false);
  assert.equal(await minimum({ installations: [] }), true);
  assert.equal(
    await minimum({
      installations: [{ ...installation, repository_selection: "selected" }],
    }),
    true,
  );
  assert.equal(
    await minimum({ routes: { private: () => json({}, { status: 500 }) } }),
    true,
  );
  const pair = await request("pair-extraordinaire");
  assert.equal(pair.result.estimate.minimum, true);
});

test("the profile is read once, anonymously, for the session's account only", async () => {
  const { github, body } = await request("pull-shark", {
    user: { id: 42, login: "new-name" },
    badges: { "pull-shark": "bronze" },
  });
  const calls = github.named("profile");
  assert.equal(calls.length, 1);
  const [{ url, method, cache, headers }] = calls;
  // The address that GitHub's robots.txt allows.
  assert.equal(
    url.href,
    "https://github.com/new-name?tab=achievements&achievement=pull-shark",
  );
  assert.equal(method, "GET");
  assert.equal(cache, "no-store");
  assert.equal(headers.get("authorization"), null);
  assert.equal(headers.get("cookie"), null);
  assert.doesNotMatch(JSON.stringify([...headers]), new RegExp(secrets.token));
  assert.doesNotMatch(JSON.stringify(body), sentinel);

  const stranger = await request("pull-shark", {
    user: { id: 43, login: "KiimyJun" },
  });
  assert.equal(stranger.response.status, 401);
  assert.equal(stranger.github.named("profile").length, 0);
});
