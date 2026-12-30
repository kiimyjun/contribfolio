import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ACHIEVEMENT_IDS,
  ACHIEVEMENTS,
  adjacentAchievement,
} from "../src/lib/achievements/definitions.ts";
import { achievementProgress } from "../src/lib/achievements/progress.ts";
import { createAchievementStore } from "../src/lib/client/achievement-store.ts";
import { createAchievementsResponse } from "../src/lib/server/github/achievement-service.ts";
import {
  config,
  createBrowser,
  createGitHub,
  json,
  secrets,
  sentinel,
  signIn,
} from "./auth-fixtures.mjs";

const PATH = "/api/me/achievements?achievement=pair-extraordinaire";
const me = { email: "42+KiimyJun@users.noreply.github.com", userId: 42 };
const friend = { email: "friend-sentinel@example.com", userId: 7 };
const stranger = { email: "stranger-sentinel@example.com", userId: null };
const claude = { email: "noreply@anthropic.com", userId: 81847 };
const bot = {
  email: "49699333+dependabot[bot]@users.noreply.github.com",
  userId: 49699333,
};

let serial = 0;
/** `commits` lists the authors of each commit: the git author comes first. */
function pull(commits, { visibility = "public", mine = true, ...rest } = {}) {
  const number = ++serial;
  return {
    id: `PR_${number}`,
    number,
    visibility,
    mine,
    merged: true,
    /** Whether commit search sees the commits: default branches only. */
    searchable: !mine,
    commits: commits.map((authors, index) => ({
      id: `C_${number}_${index}`,
      sha: `abc${number}f${index}`,
      authors,
    })),
    ...rest,
  };
}

/** A GitHub where the same PRs can be read through GraphQL and REST. */
function createPairGitHub(pulls, { routes, ...options } = {}) {
  const side = (q) => (q.includes("is:private") ? "private" : "public");
  const page = (items, { url }) => {
    const size = Number(url.searchParams.get("per_page"));
    const start = (Number(url.searchParams.get("page") ?? 1) - 1) * size;
    return json({
      total_count: items.length,
      incomplete_results: false,
      items: items.slice(start, start + size),
    });
  };
  const issues = (call) =>
    page(
      pulls
        .filter((p) => p.mine && p.merged && p.visibility === side(call.q))
        .map(({ id, number }) => ({
          node_id: id,
          number,
          repository_url: "https://api.github.com/repos/owner-sentinel/repo",
          title: "title-sentinel",
        })),
      call,
    );
  const all = pulls.flatMap((p) => p.commits.map((c) => ({ ...c, pull: p })));
  return createGitHub({
    ...options,
    routes: {
      public: issues,
      private: issues,
      "commit-search": (call) => {
        const addresses = [...call.q.matchAll(/"([^"]+@[^"]+)"/g)].map(
          ([, address]) => address.toLowerCase(),
        );
        return page(
          all
            .filter(
              ({ pull: p, authors: [author, ...others] }) =>
                p.searchable &&
                (addresses.length
                  ? others.some((o) =>
                      addresses.some((a) => o.email.toLowerCase().includes(a)),
                    )
                  : author.userId === 42 && others.length),
            )
            .map(({ id, sha, pull: p }) => ({
              node_id: id,
              sha,
              repository: {
                name: "repo",
                private: p.visibility === "private",
                owner: { login: "owner-sentinel" },
              },
              commit: { message: "message-sentinel" },
            })),
          call,
        );
      },
      graphql: ({ body }) => {
        const { query, variables } = JSON.parse(body);
        const nodes = variables.ids.map((id) => {
          if (query.includes("associatedPullRequests")) {
            const { pull: p } = all.find((c) => c.id === id);
            const nodes = [{ id: p.id, merged: p.merged }];
            return { associatedPullRequests: { nodes } };
          }
          const { commits } = pulls.find((p) => p.id === id);
          return {
            id,
            commits: {
              pageInfo: { hasNextPage: commits.length > 100 },
              nodes: commits.slice(0, 100).map(({ authors }) => ({
                commit: {
                  authors: {
                    nodes: authors.map(({ email, userId }) => ({
                      email,
                      user: userId && { databaseId: userId },
                    })),
                  },
                },
              })),
            },
          };
        });
        return json({ data: { nodes } });
      },
      "commit-pulls": ({ url }) => {
        const sha = url.pathname.split("/").at(-2);
        const { pull: p } = all.find((c) => c.sha === sha);
        return json([
          {
            node_id: p.id,
            number: p.number,
            merged_at: p.merged ? "2026-12-01T00:00:00Z" : null,
          },
        ]);
      },
      "pull-commits": ({ url }) => {
        const number = Number(url.pathname.split("/").at(-2));
        const { commits } = pulls.find((p) => p.number === number);
        return json(
          commits
            .slice(0, 100)
            .map(({ sha, authors: [author, ...others] }) => ({
              sha,
              author: author.userId && { id: author.userId },
              commit: {
                author: { email: author.email },
                message: [
                  "subject-sentinel\n",
                  ...others.map((o) => `Co-authored-by: Name <${o.email}>`),
                ].join("\n"),
              },
            })),
        );
      },
      ...routes,
    },
  });
}

async function request(pulls, options, path = PATH, limit = () => null) {
  const browser = createBrowser();
  await signIn(browser, createGitHub());
  const github = createPairGitHub(pulls, options);
  const response = browser.receive(
    await createAchievementsResponse(
      browser.request(path),
      config,
      limit,
      github.fetcher,
    ),
  );
  const body = await response.json();
  return { browser, github, response, body, result: body.achievements?.[0] };
}

const fails =
  (status, headers = {}) =>
  () =>
    json({ message: "failure-sentinel" }, { status, headers });
const limited = { "x-ratelimit-remaining": "0", "retry-after": "30" };
const both = ["public", "private"];

test("Pair Extraordinaire tiers change exactly at their thresholds", () => {
  const cases = [
    [0, "Locked", "Base", 1, 0],
    [1, "Base", "Bronze", 9, 10],
    [9, "Base", "Bronze", 1, 90],
    [10, "Bronze", "Silver", 14, 41.66],
    [23, "Bronze", "Silver", 1, 95.83],
    [24, "Silver", "Gold", 24, 50],
    [47, "Silver", "Gold", 1, 97.91],
  ];
  for (const [count, tier, next, remaining, percent] of cases) {
    const progress = achievementProgress(
      ACHIEVEMENTS["pair-extraordinaire"],
      count,
    );
    assert.equal(progress.tier, tier, `${count}`);
    assert.equal(progress.next.tier, next);
    assert.equal(progress.next.remaining, remaining);
    assert.equal(progress.percent, percent);
  }
  assert.deepEqual(
    achievementProgress(ACHIEVEMENTS["pair-extraordinaire"], 48),
    { count: 48, tier: "Gold", next: null, percent: 100 },
  );
});

test("only a commit that names the user and another author counts", async () => {
  const cases = [
    ["the user with a co-author", [[me, friend]], 1],
    ["the user as the co-author", [[friend, me]], 1],
    ["an address without an account", [[me, stranger]], 1],
    ["an AI tool, as GitHub's own badge does", [[me, claude]], 1],
    ["a bot", [[me, bot]], 1],
    ["the user as co-author of an AI tool", [[claude, me]], 1],
    ["one pair among ordinary commits", [[me], [friend], [me, friend]], 1],
    ["separate commits by two people", [[me], [friend]], 0],
    ["the user alone", [[me], [me]], 0],
    ["a pair without the user", [[me], [friend, stranger]], 0],
    ["the user listed twice", [[me, me]], 0],
  ];
  for (const visibility of both)
    for (const [name, commits, count] of cases) {
      const { result } = await request([pull(commits, { visibility })]);
      assert.deepEqual(
        result.sources[visibility],
        { status: "complete", count },
        `${visibility}: ${name}`,
      );
    }
});

test("a PR counts once, however many paired commits and searches find it", async () => {
  for (const visibility of both) {
    const { result } = await request([
      pull(
        [
          [me, friend],
          [friend, me],
          [me, stranger],
        ],
        { visibility, searchable: true },
      ),
    ]);
    assert.equal(result.progress.count, 1, visibility);
    assert.equal(result.partial, false);
  }
});

test("a co-author who did not open the PR is counted, once it is merged", async () => {
  for (const visibility of both) {
    const { result } = await request([
      pull([[friend], [friend, me]], { visibility, mine: false }),
      pull([[me, friend]], { visibility, mine: false }),
      pull([[friend, me]], { visibility, mine: false, merged: false }),
    ]);
    assert.deepEqual(
      result.sources[visibility],
      { status: "complete", count: 2 },
      visibility,
    );
  }
});

test("a public profile address identifies the user in a trailer", async () => {
  const address = { email: "Me@Example.com", userId: null };
  const pulls = both.map((visibility) =>
    pull([[friend, address]], { visibility, mine: false }),
  );
  const user = { id: 42, login: "KiimyJun", email: "me@example.com" };
  assert.equal((await request(pulls, { user })).result.progress.count, 2);
  assert.equal((await request(pulls)).result.progress.count, 0);
});

test("long histories are paged, then capped and reported as a minimum", async () => {
  const many = (length) => Array.from({ length }, () => pull([[me, friend]]));
  const paged = await request(many(150));
  assert.deepEqual(paged.result.sources.public, {
    status: "complete",
    count: 150,
  });
  assert.equal(paged.github.named("public").length, 2);
  const capped = await request(many(450));
  assert.deepEqual(capped.result.sources.public, {
    status: "incomplete",
    count: 200,
  });
  assert.equal(capped.result.partial, true);
  assert.ok(capped.github.calls.length < 25, `${capped.github.calls.length}`);
});

test("a PR too long to read in full makes the count a minimum", async () => {
  const alone = Array.from({ length: 101 }, () => [me]);
  for (const visibility of both) {
    const { result } = await request([
      pull(alone, { visibility }),
      pull([[me, friend]], { visibility }),
    ]);
    assert.deepEqual(result.sources[visibility], {
      status: "incomplete",
      count: 1,
    });
  }
});

test("a failed lookup is never shown as zero", async () => {
  const pulls = both.map((visibility) => pull([[me]], { visibility }));
  const cases = [
    [{ "pull-commits": fails(500) }, "private", "failed"],
    [{ "pull-commits": fails(403) }, "private", "not_permitted"],
    [{ "pull-commits": fails(403, limited) }, "private", "rate_limited"],
    [{ private: fails(500) }, "private", "failed"],
    [{ graphql: fails(502) }, "public", "failed"],
    [
      { graphql: () => json({ errors: [{ type: "RATE_LIMITED" }] }) },
      "public",
      "rate_limited",
    ],
  ];
  for (const [routes, side, reason] of cases) {
    const { response, body, result } = await request(pulls, { routes });
    assert.equal(response.status, 200);
    assert.deepEqual(result.sources[side], { status: "unavailable", reason });
    assert.doesNotMatch(JSON.stringify(body), sentinel);
  }
  const none = await request(pulls, {
    routes: { "commit-search": fails(500) },
  });
  assert.equal(none.response.status, 502);
  const zero = await request(pulls);
  assert.deepEqual(zero.result.sources, {
    public: { status: "complete", count: 0 },
    private: { status: "complete", count: 0 },
  });
});

test("what was confirmed is kept when another lookup fails", async () => {
  const pulls = both.map((visibility) => pull([[me, friend]], { visibility }));
  const { result } = await request(pulls, {
    routes: { "commit-search": fails(500) },
  });
  assert.deepEqual(result.sources, {
    public: { status: "incomplete", count: 1 },
    private: { status: "incomplete", count: 1 },
  });
  assert.equal(result.partial, true);

  const unreadable = await request(pulls, {
    routes: {
      graphql: () =>
        json({ data: { nodes: [null] }, errors: [{ type: "FORBIDDEN" }] }),
    },
  });
  assert.equal(unreadable.result.sources.public.status, "incomplete");
});

test("one lookup sends few searches, one at a time, since GitHub refuses bursts", async () => {
  const user = { id: 42, login: "KiimyJun", email: "me@example.com" };
  let running = 0;
  let most = 0;
  const slow = (handler) => async (call) => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, 2));
    running--;
    return handler(call);
  };
  const none = () =>
    json({ total_count: 0, incomplete_results: false, items: [] });
  const { github, result } = await request([], {
    user,
    routes: {
      public: slow(none),
      private: slow(none),
      "commit-search": slow(none),
    },
  });
  assert.equal(most, 1);
  assert.equal(result.partial, false);
  assert.equal(github.named("public").length, 1);
  assert.equal(github.named("private").length, 1);
  assert.deepEqual(
    github.named("commit-search").map(({ q }) => q),
    [
      '"KiimyJun@users.noreply.github.com" OR "me@example.com"',
      'author:KiimyJun "co-authored-by"',
    ],
  );
});

test("a rate limit stops the remaining requests", async () => {
  const pulls = Array.from({ length: 100 }, () =>
    pull([[me, friend]], { visibility: "private" }),
  );
  const { github } = await request(pulls, {
    routes: { "pull-commits": fails(403, limited) },
  });
  assert.ok(github.named("pull-commits").length <= 8);
});

test("an ended login signs out, whichever lookup notices", async () => {
  const pulls = both.map((visibility) =>
    pull([[friend, me]], { visibility, mine: false }),
  );
  for (const name of [
    "public",
    "private",
    "commit-search",
    "graphql",
    "commit-pulls",
    "pull-commits",
  ]) {
    const { response, body, browser } = await request(pulls, {
      routes: { [name]: fails(401) },
    });
    assert.equal(response.status, 401, name);
    assert.equal(body.error.code, "SESSION_EXPIRED");
    assert.equal(browser.cookies.size, 0);
  }
});

test("only endpoints open to Pull requests: read are used, and nothing about the PRs leaves", async () => {
  const { response, body, github } = await request(
    both.flatMap((visibility) => [
      pull([[me, friend]], { visibility }),
      pull([[friend, me]], { visibility, mine: false }),
    ]),
    undefined,
    `${PATH}&username=torvalds&userId=1024025`,
  );
  assert.equal(body.achievements[0].progress.count, 4);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.doesNotMatch(JSON.stringify(body), sentinel);
  assert.doesNotMatch(JSON.stringify(body), /PR_|abc\d|noreply/);
  for (const call of github.calls) {
    if (call.name === "profile") assert.equal(call.authorization, null);
    else assert.match(call.authorization, new RegExp(`${secrets.token}$`));
    assert.equal(call.cache, "no-store");
    assert.equal(call.method, call.name === "graphql" ? "POST" : "GET");
    assert.doesNotMatch(call.url.href, /torvalds|1024025|\/contents|\/git\//);
    assert.doesNotMatch(call.body ?? "", /mutation/);
  }
  // Private repositories are never read through GraphQL.
  const ids = github
    .named("graphql")
    .flatMap(({ body }) => JSON.parse(body).variables.ids);
  assert.equal(ids.length, 3);
});

test("each badge is looked up on its own, and only for a signed-in user", async () => {
  const seen = [];
  const limit = (userId, id) => {
    seen.push([userId, id]);
    return null;
  };
  const shark = await request([], undefined, "/api/me/achievements", limit);
  assert.equal(shark.result.id, "pull-shark");
  for (const name of ["commit-search", "graphql", "pull-commits"])
    assert.equal(shark.github.named(name).length, 0);
  const pair = await request([], undefined, PATH, limit);
  assert.equal(pair.result.id, "pair-extraordinaire");
  assert.equal(pair.body.achievements.length, 1);
  assert.deepEqual(seen, [
    [42, "pull-shark"],
    [42, "pair-extraordinaire"],
  ]);

  for (const id of ["yolo", "toString", ""]) {
    const { response, github } = await request(
      [],
      undefined,
      `/api/me/achievements?achievement=${id}`,
      assert.fail,
    );
    assert.equal(response.status, 400, id);
    assert.equal(github.calls.length, 0);
  }
  const github = createPairGitHub([]);
  const response = await createAchievementsResponse(
    createBrowser().request(PATH),
    config,
    assert.fail,
    github.fetcher,
  );
  assert.equal(response.status, 401);
  assert.equal(github.calls.length, 0);
});

test("switching goes round in both directions, starting at Pull Shark", () => {
  assert.deepEqual(ACHIEVEMENT_IDS, ["pull-shark", "pair-extraordinaire"]);
  for (const offset of [1, -1]) {
    const next = adjacentAchievement("pull-shark", offset);
    assert.equal(next, "pair-extraordinaire");
    assert.equal(adjacentAchievement(next, offset), "pull-shark");
  }
});

/** A store whose requests are answered by hand. */
function createStore() {
  const session = { user: { id: 42 } };
  let notify;
  const requests = [];
  const store = createAchievementStore(
    (id, signal) =>
      new Promise((resolve, reject) =>
        requests.push({ id, signal, resolve, reject }),
      ),
    { getState: () => session, subscribe: (listener) => (notify = listener) },
  );
  return {
    store,
    requests,
    signInAs(user) {
      session.user = user;
      notify();
    },
  };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("a badge is requested when first shown, and switching back reuses it", async () => {
  const { store, requests } = createStore();
  assert.equal(requests.length, 0);
  void store.load("pull-shark");
  void store.load("pull-shark");
  void store.refresh("pull-shark");
  assert.deepEqual(
    requests.map(({ id }) => id),
    ["pull-shark"],
  );
  requests[0].resolve({ userId: 42 });
  await settle();
  void store.load("pair-extraordinaire");
  void store.load("pull-shark");
  void store.load("pair-extraordinaire");
  assert.equal(requests.length, 2);
  requests[1].reject(new Error("down"));
  await settle();
  void store.load("pair-extraordinaire");
  assert.equal(requests.length, 2);
  assert.equal(store.getState()["pair-extraordinaire"].error.message, "down");
  assert.deepEqual(store.getState()["pull-shark"].data, { userId: 42 });

  void store.refresh("pull-shark");
  assert.equal(requests.length, 3);
  assert.deepEqual(store.getState()["pull-shark"], {
    data: { userId: 42 },
    error: null,
    loading: true,
  });
});

test("logging out or switching accounts drops the numbers and any late answer", async () => {
  for (const next of [null, { id: 7 }]) {
    const { store, requests, signInAs } = createStore();
    void store.load("pull-shark");
    requests[0].resolve({ userId: 42 });
    await settle();
    void store.load("pair-extraordinaire");
    signInAs({ id: 42 });
    assert.ok(store.getState()["pull-shark"].data);
    signInAs(next);
    assert.deepEqual(store.getState(), {});
    assert.equal(requests[1].signal.aborted, true);
    requests[1].resolve({ userId: 42 });
    await settle();
    assert.deepEqual(store.getState(), {});
  }
});
