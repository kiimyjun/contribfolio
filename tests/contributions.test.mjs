import assert from "node:assert/strict";
import { mock, test } from "node:test";
import {
  buildContributionSnapshot,
  buildContributionsPage,
  createContributionsResponse,
  loadContributionCategory,
  parseContributionQuery,
} from "../src/lib/server/github/contributions-service.ts";
import { GitHubApiError } from "../src/lib/server/github/errors.ts";

function item(number, overrides = {}) {
  return {
    number,
    title: `Contribution ${number}`,
    repository_url: "https://api.github.com/repos/community/project",
    html_url: "https://untrusted.example/secret",
    user: { login: "KiimyJun", email: "secret@example.test" },
    body: "private details are not part of the response",
    state: "closed",
    created_at: new Date(Date.UTC(2026, 0, number)).toISOString(),
    updated_at: "2026-12-01T00:00:00Z",
    pull_request: { merged_at: "2026-12-01T00:00:00Z" },
    ...overrides,
  };
}

async function category(items, kind = "pr", extra = {}) {
  return loadContributionCategory("kiimyjun", kind, async () => ({
    data: {
      total_count: items.length,
      incomplete_results: false,
      items,
      ...extra,
    },
  }));
}

async function snapshot(prs = [], issues = []) {
  return buildContributionSnapshot(
    "kiimyjun",
    ...(await Promise.allSettled([category(prs), category(issues, "issue")])),
  );
}

const query = (value = "") =>
  parseContributionQuery(new URLSearchParams(value));

test("search always scopes to public authored activity outside the user's own repositories", async () => {
  const search = mock.fn(async () => ({
    data: { total_count: 0, incomplete_results: false, items: [] },
  }));
  await loadContributionCategory(" @KIIMYJUN ", "pr", search);
  await loadContributionCategory("kiimyjun", "issue", search);
  assert.deepEqual(
    search.mock.calls.map((call) => call.arguments[0].q),
    [
      "is:pr is:public author:kiimyjun -user:kiimyjun",
      "is:issue is:public author:kiimyjun -user:kiimyjun",
    ],
  );
  assert.equal(search.mock.calls[0].arguments[0].per_page, 100);
  await assert.rejects(loadContributionCategory("../bad", "pr", search), {
    code: "INVALID_USERNAME",
  });
  assert.equal(search.mock.callCount(), 2);
});

test("validates author, ownership, visibility, kind and canonical links without exposing upstream fields", async () => {
  const items = [
    item(1),
    item(2, { repository_url: "https://api.github.com/repos/KIIMYJUN/own" }),
    item(3, { user: { login: "someone-else" } }),
    item(4, { repository: { private: true } }),
    item(5, { repository: { visibility: "internal" } }),
    item(6, {
      repository_url: "https://api.github.com.evil.example/repos/org/repo",
    }),
    item(7, { repository_url: "http://api.github.com/repos/org/repo" }),
    item(8, { repository_url: "https://api.github.com/repos/org/repo/extra" }),
    item(9, { pull_request: undefined }),
    item(10, { created_at: "invalid" }),
    item(11, { state: "unknown" }),
    item(-1),
    item(1),
  ];
  const result = await category(items);
  assert.equal(result.items.length, 1);
  assert.equal(result.coverage.status, "partial");
  assert.equal(result.coverage.omittedCount, 12);
  assert.equal(
    result.items[0].url,
    "https://github.com/community/project/pull/1",
  );
  assert.doesNotMatch(
    JSON.stringify(result),
    /secret|untrusted|email|private details|html_url|body/,
  );
  const issues = await category(
    [item(1), item(2, { pull_request: undefined })],
    "issue",
  );
  assert.equal(issues.items.length, 1);
  assert.equal(
    issues.items[0].url,
    "https://github.com/community/project/issues/2",
  );
});

test("merged PRs are a subset, closed unmerged PRs are not merged, and empty counts are real zeros", async () => {
  const data = buildContributionsPage(
    await snapshot(
      [
        item(1),
        item(2, { pull_request: { merged_at: null } }),
        item(3, { state: "open", pull_request: {} }),
      ],
      [item(4, { pull_request: undefined })],
    ),
    query(),
  );
  assert.deepEqual(data.summary, { prs: 3, mergedPrs: 1, issues: 1 });
  assert.equal(data.pagination.totalItems, 4);
  assert.deepEqual(
    data.items.map((entry) => entry.status),
    ["closed", "open", "closed", "merged"],
  );
  assert.deepEqual(buildContributionsPage(await snapshot(), query()).summary, {
    prs: 0,
    mergedPrs: 0,
    issues: 0,
  });
});

test("missing or invalid merge metadata makes only the affected merged totals unknown", async () => {
  const data = buildContributionsPage(
    await snapshot([
      item(1),
      item(2, { pull_request: {} }),
      item(3, {
        repository_url: "https://api.github.com/repos/another/project",
      }),
      item(4, { pull_request: { merged_at: "invalid" } }),
    ]),
    query(),
  );
  assert.deepEqual(data.summary, { prs: 4, mergedPrs: null, issues: 0 });
  assert.equal(data.unknownMergedCount, 2);
  assert.equal(
    data.projects.find((project) => project.repository === "another/project")
      .mergedPrs,
    1,
  );
  assert.equal(
    data.projects.find((project) => project.repository === "community/project")
      .mergedPrs,
    null,
  );
  assert.equal(
    buildContributionsPage(
      await snapshot([item(1), item(2, { pull_request: {} })]),
      query("kind=merged"),
    ).items.length,
    1,
  );
});

test("limits upstream pagination to 200 items per category and declares truncated scope", async () => {
  const search = mock.fn(async ({ page }) => ({
    data: {
      total_count: 500,
      incomplete_results: false,
      items: Array.from({ length: 100 }, (_, index) =>
        item((page - 1) * 100 + index + 1),
      ),
    },
  }));
  const result = await loadContributionCategory("kiimyjun", "pr", search);
  assert.equal(search.mock.callCount(), 2);
  assert.deepEqual(
    search.mock.calls.map((call) => call.arguments[0].page),
    [1, 2],
  );
  assert.equal(result.items.length, 200);
  assert.equal(result.coverage.matchedCount, 500);
  assert.equal(result.coverage.status, "partial");
  assert.equal(result.coverage.limit, 200);
});

test("incomplete search, changing totals, duplicate pages and short pages remain partial", async () => {
  assert.equal(
    (await category([item(1)], "pr", { incomplete_results: true })).coverage
      .status,
    "partial",
  );
  assert.equal(
    (await category([], "pr", { total_count: 8 })).coverage.status,
    "partial",
  );
  const result = await loadContributionCategory(
    "kiimyjun",
    "pr",
    async ({ page }) => ({
      data: {
        total_count: page === 1 ? 200 : 201,
        incomplete_results: false,
        items: Array.from({ length: 100 }, (_, index) => item(index + 1)),
      },
    }),
  );
  assert.equal(result.items.length, 100);
  assert.equal(result.coverage.omittedCount, 100);
  assert.equal(result.coverage.incompleteResults, true);
  assert.equal(result.coverage.status, "partial");
});

test("a failed category is unavailable instead of zero and preserves the other category", async () => {
  const prs = await category([item(1)]);
  const issues = await category(
    [item(2, { pull_request: undefined })],
    "issue",
  );
  const failed = {
    status: "rejected",
    reason: {
      status: 429,
      message: "Authorization secret",
      response: { headers: { "retry-after": "120" } },
    },
  };
  const prOnly = buildContributionsPage(
    buildContributionSnapshot(
      "kiimyjun",
      { status: "fulfilled", value: prs },
      failed,
    ),
    query(),
  );
  assert.deepEqual(prOnly.summary, { prs: 1, mergedPrs: 1, issues: null });
  assert.equal(prOnly.projects[0].issues, null);
  assert.equal(prOnly.coverage.issues.error.retryAfterSeconds, 120);
  const issueOnly = buildContributionsPage(
    buildContributionSnapshot("kiimyjun", failed, {
      status: "fulfilled",
      value: issues,
    }),
    query(),
  );
  assert.deepEqual(issueOnly.summary, {
    prs: null,
    mergedPrs: null,
    issues: 1,
  });
  assert.equal(issueOnly.projects[0].prs, null);
  assert.doesNotMatch(
    JSON.stringify([prOnly, issueOnly]),
    /Authorization|secret/,
  );
  assert.throws(() => buildContributionSnapshot("kiimyjun", failed, failed), {
    code: "GITHUB_RATE_LIMITED",
    status: 429,
  });
});

test("a second page failure cannot masquerade as a complete category", async () => {
  await assert.rejects(
    loadContributionCategory("kiimyjun", "pr", async ({ page }) => {
      if (page === 2) throw { status: 500, message: "secret" };
      return {
        data: {
          total_count: 200,
          incomplete_results: false,
          items: Array.from({ length: 100 }, (_, i) => item(i + 1)),
        },
      };
    }),
    { code: "GITHUB_UNAVAILABLE" },
  );
});

test("history pagination and filters do not change summary or project counts", async () => {
  const value = await snapshot(
    Array.from({ length: 45 }, (_, i) =>
      item(i + 1, {
        repository_url: `https://api.github.com/repos/${i < 30 ? "community" : "another"}/project`,
        pull_request: { merged_at: i % 2 ? null : "2026-12-01T00:00:00Z" },
      }),
    ),
    [item(60, { pull_request: undefined })],
  );
  const first = buildContributionsPage(value, query());
  const second = buildContributionsPage(value, query("page=2"));
  assert.equal(first.items.length, 20);
  assert.equal(second.items.length, 20);
  assert.equal(first.pagination.totalPages, 3);
  assert.equal(
    new Set([...first.items, ...second.items].map((entry) => entry.id)).size,
    40,
  );
  assert.deepEqual(first.summary, second.summary);
  const filtered = buildContributionsPage(
    value,
    query("kind=merged&repository=COMMUNITY/PROJECT"),
  );
  assert.equal(filtered.pagination.totalItems, 15);
  assert.ok(
    filtered.items.every(
      (entry) => entry.merged && entry.repository === "community/project",
    ),
  );
  assert.deepEqual(filtered.summary, first.summary);
  assert.deepEqual(filtered.projects, first.projects);
  assert.equal(
    buildContributionsPage(value, query("kind=issue")).items.length,
    1,
  );
  assert.throws(() => buildContributionsPage(value, query("page=4")), {
    code: "INVALID_QUERY",
  });
});

test("projects are grouped case insensitively and ranked without double counting merges", async () => {
  const value = await snapshot(
    [
      item(1),
      item(2, {
        repository_url: "https://api.github.com/repos/Community/Project",
      }),
      item(3, {
        repository_url: "https://api.github.com/repos/another/repo",
        pull_request: { merged_at: null },
      }),
    ],
    [4, 5].map((number) =>
      item(number, {
        repository_url: "https://api.github.com/repos/another/repo",
        pull_request: undefined,
      }),
    ),
  );
  const result = buildContributionsPage(value, query());
  assert.equal(result.projects.length, 2);
  assert.equal(result.projects[0].repository, "another/repo");
  assert.deepEqual(
    result.projects.map((project) => [
      project.prs,
      project.mergedPrs,
      project.issues,
    ]),
    [
      [1, 0, 2],
      [2, 2, 0],
    ],
  );
});

test("invalid usernames, unknown or duplicate filters and malformed pages fail before lookup", async () => {
  const lookup = mock.fn();
  for (const params of [
    "page=0",
    "page=-1",
    "page=1.5",
    "page=01",
    "page=21",
    "page=Infinity",
    "page=",
    "page=1&page=2",
    "kind=review",
    "kind=pr&kind=issue",
    "unknown=1",
    "repository=../bad",
    "repository=org/repo/extra",
  ]) {
    const response = await createContributionsResponse(
      "kiimyjun",
      new URLSearchParams(params),
      lookup,
    );
    assert.equal(response.status, 400, params);
    assert.equal((await response.json()).error.code, "INVALID_QUERY", params);
  }
  assert.equal(
    (await createContributionsResponse("../bad", new URLSearchParams(), lookup))
      .status,
    400,
  );
  assert.equal(lookup.mock.callCount(), 0);
});

test("API responses normalize usernames and preserve public errors with no-store and Retry-After", async () => {
  const value = await snapshot([item(1)]);
  const lookup = mock.fn(async () => value);
  const success = await createContributionsResponse(
    " @KIIMYJUN ",
    new URLSearchParams(),
    lookup,
  );
  assert.equal(lookup.mock.calls[0].arguments[0], "kiimyjun");
  assert.equal(success.status, 200);
  assert.equal(success.headers.get("cache-control"), "no-store");
  assert.equal((await success.json()).contributions.summary.prs, 1);
  for (const [error, status, code] of [
    [new GitHubApiError("GITHUB_RATE_LIMITED", 90), 429, "GITHUB_RATE_LIMITED"],
    [
      new GitHubApiError("ORGANIZATION_NOT_SUPPORTED"),
      422,
      "ORGANIZATION_NOT_SUPPORTED",
    ],
    [new GitHubApiError("USER_NOT_FOUND"), 404, "USER_NOT_FOUND"],
    [new Error("Authorization credential secret stack"), 500, "INTERNAL_ERROR"],
  ]) {
    const response = await createContributionsResponse(
      "kiimyjun",
      new URLSearchParams(),
      async () => {
        throw error;
      },
    );
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(
      response.headers.get("retry-after"),
      status === 429 ? "90" : null,
    );
    const body = await response.json();
    assert.equal(body.error.code, code);
    assert.doesNotMatch(
      JSON.stringify(body),
      /Authorization|credential|secret|stack/,
    );
  }
});
