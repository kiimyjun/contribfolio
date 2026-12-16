import assert from "node:assert/strict";
import { mock, test } from "node:test";
import {
  loadPublicIssue,
  createPublicIssueResponse,
} from "../src/lib/server/github/public-issue-service.ts";
import { loadPublicPullRequest } from "../src/lib/server/github/public-pr-service.ts";

const project = {
  full_name: "Community/Project",
  private: false,
  visibility: "public",
};
const entry = {
  number: 101,
  title: "Public issue",
  state: "open",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-02T00:00:00Z",
  body: "credential=hidden",
  html_url: "https://evil.example",
  user: { login: "someone-else", email: "secret@example.test" },
};
const repo = async () => ({ data: project });

test("loads issues written by other people with an explicit safe public field whitelist", async () => {
  const result = await loadPublicIssue(
    "community/project",
    101,
    repo,
    async () => ({ data: entry }),
  );
  assert.equal(result.kind, "issue");
  assert.equal(result.url, "https://github.com/Community/Project/issues/101");
  assert.equal(result.repository, "Community/Project");
  assert.doesNotMatch(
    JSON.stringify(result),
    /credential|hidden|secret|email|evil|body/,
  );
});

for (const [label, data] of [
  ["private", { ...project, private: true }],
  ["internal", { ...project, visibility: "internal" }],
  ["missing visibility proof", { ...project, private: undefined }],
  ["repository mismatch", { ...project, full_name: "other/repo" }],
]) {
  test(`never requests issue details for ${label} repositories`, async () => {
    const getIssue = mock.fn();
    await assert.rejects(
      loadPublicIssue(
        "community/project",
        101,
        async () => ({ data }),
        getIssue,
      ),
      { code: "ISSUE_NOT_FOUND" },
    );
    assert.equal(getIssue.mock.callCount(), 0);
  });
}

test("rejects PRs masquerading as issues and malformed issue metadata", async () => {
  for (const change of [
    { pull_request: {} },
    { number: 999 },
    { state: "merged" },
    { created_at: "invalid" },
  ])
    await assert.rejects(
      loadPublicIssue("community/project", 101, repo, async () => ({
        data: { ...entry, ...change },
      })),
      { code: "ISSUE_NOT_FOUND" },
    );
});

test("invalid issue routes fail before profile or repository lookups", async () => {
  const lookup = mock.fn();
  for (const query of [
    "",
    "repository=community/project&number=0",
    "repository=community/project&number=01",
    "repository=kiimyjun/own&number=1",
    "repository=../bad&number=1",
    "repository=community/project&number=1&token=secret",
    "repository=community/project&number=1&number=2",
  ])
    assert.equal(
      (
        await createPublicIssueResponse(
          "kiimyjun",
          new URLSearchParams(query),
          lookup,
        )
      ).status,
      400,
    );
  assert.equal(
    (
      await createPublicIssueResponse(
        "../bad",
        new URLSearchParams("repository=community/project&number=1"),
        lookup,
      )
    ).status,
    400,
  );
  assert.equal(lookup.mock.callCount(), 0);
});

test("public issue route normalizes lookup keys and avoids browser caching", async () => {
  const lookup = mock.fn(async () => ({ kind: "issue", number: 101 }));
  const response = await createPublicIssueResponse(
    " @KIIMYJUN ",
    new URLSearchParams("repository=Community/Project&number=101"),
    lookup,
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(lookup.mock.calls[0].arguments, [
    "kiimyjun",
    "community/project",
    101,
  ]);
});

function pull(overrides = {}) {
  return {
    ...entry,
    user: { login: "KiimyJun" },
    base: { repo: project },
    merged_at: "2026-12-02T00:00:00Z",
    state: "closed",
    ...overrides,
  };
}

test("individually resolved PRs must be public and authored by the requested user", async () => {
  const result = await loadPublicPullRequest(
    "kiimyjun",
    "community/project",
    101,
    repo,
    async () => ({ data: pull() }),
  );
  assert.equal(result.merged, true);
  assert.equal(result.status, "merged");
  assert.equal(result.url, "https://github.com/Community/Project/pull/101");
  assert.doesNotMatch(
    JSON.stringify(result),
    /credential|hidden|email|evil|body/,
  );
  for (const change of [
    { user: { login: "someone-else" } },
    { base: { repo: { ...project, private: true } } },
    { base: { repo: { ...project, full_name: "other/repo" } } },
  ])
    await assert.rejects(
      loadPublicPullRequest(
        "kiimyjun",
        "community/project",
        101,
        repo,
        async () => ({ data: pull(change) }),
      ),
      { code: "CONTRIBUTION_NOT_FOUND" },
    );
});

test("private and own repositories never reach the direct PR request", async () => {
  const getPull = mock.fn();
  const getRepo = mock.fn(async () => ({
    data: { ...project, private: true },
  }));
  await assert.rejects(
    loadPublicPullRequest(
      "kiimyjun",
      "community/project",
      101,
      getRepo,
      getPull,
    ),
    { code: "CONTRIBUTION_NOT_FOUND" },
  );
  await assert.rejects(
    loadPublicPullRequest("kiimyjun", "kiimyjun/own", 101, getRepo, getPull),
    { code: "INVALID_QUERY" },
  );
  assert.equal(getPull.mock.callCount(), 0);
  assert.equal(getRepo.mock.callCount(), 1);
});

test("a closed direct PR without a merge timestamp remains unmerged", async () => {
  const result = await loadPublicPullRequest(
    "kiimyjun",
    "community/project",
    101,
    repo,
    async () => ({ data: pull({ merged_at: null }) }),
  );
  assert.equal(result.merged, false);
  assert.equal(result.status, "closed");
});

test("upstream errors retain safe retry guidance and never disclose credentials", async () => {
  const response = await createPublicIssueResponse(
    "kiimyjun",
    new URLSearchParams("repository=community/project&number=101"),
    async () =>
      loadPublicIssue(
        "community/project",
        101,
        async () => {
          throw {
            status: 429,
            message: "secret credential",
            response: { headers: { "retry-after": "120" } },
          };
        },
        mock.fn(),
      ),
  );
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "120");
  assert.doesNotMatch(
    JSON.stringify(await response.json()),
    /secret|credential/,
  );
});
