import { GitHubApiError } from "../src/lib/server/github/errors.ts";
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import {
  createProfileResponse,
  loadPublicProfile,
} from "../src/lib/server/github/profile-service.ts";

const user = {
  id: 169520290,
  login: "KiimyJun",
  type: "User",
  name: null,
  bio: null,
  company: null,
  location: null,
  public_repos: 0,
  created_at: "2024-05-12T00:00:00Z",
  followers: 123,
  following: 456,
  private_gists: 9,
  total_private_repos: 11,
  email: "private@example.test",
  avatar_url: "https://example.test/private-avatar?secret=hidden",
};

test("returns an explicit public field whitelist, preserves empty values and uses safe links", async () => {
  const request = mock.fn(async () => ({ data: user }));
  const profile = await loadPublicProfile(" @KiimyJun ", request);
  assert.equal(request.mock.calls[0].arguments[0].username, "kiimyjun");
  assert.deepEqual(profile, {
    id: 169520290,
    username: "KiimyJun",
    name: null,
    bio: null,
    company: null,
    location: null,
    publicRepos: 0,
    createdAt: user.created_at,
    fetchedAt: profile.fetchedAt,
    avatarUrl: "https://avatars.githubusercontent.com/u/169520290?v=4&s=192",
    profileUrl: "https://github.com/KiimyJun",
  });
  assert.ok(Number.isFinite(Date.parse(profile.fetchedAt)));
  assert.doesNotMatch(
    JSON.stringify(profile),
    /private|secret|followers|following/,
  );
});

test("invalid input never reaches the upstream request or cached lookup", async () => {
  const request = mock.fn();
  await assert.rejects(loadPublicProfile("../invalid", request), {
    code: "INVALID_USERNAME",
  });
  const response = await createProfileResponse("../invalid", request);
  assert.equal(response.status, 400);
  assert.equal(request.mock.callCount(), 0);
});

test("organizations are distinguished from user profiles", async () => {
  await assert.rejects(
    loadPublicProfile("github", async () => ({
      data: { ...user, type: "Organization" },
    })),
    { code: "ORGANIZATION_NOT_SUPPORTED", status: 422 },
  );
});

test("authenticated access cannot expose a nonpublic user view", async () => {
  const response = await createProfileResponse("kiimyjun", (username) =>
    loadPublicProfile(username, async () => ({
      data: { ...user, user_view_type: "private" },
    })),
  );
  assert.equal(response.status, 404);
  const body = await response.json();
  assert.equal(body.error.code, "USER_NOT_FOUND");
  assert.equal("profile" in body, false);
});

for (const [label, failure, code, status] of [
  ["not found", { status: 404 }, "USER_NOT_FOUND", 404],
  [
    "invalid server token",
    { status: 401, message: "credential=hidden" },
    "SERVICE_UNAVAILABLE",
    503,
  ],
  [
    "forbidden without quota exhaustion",
    { status: 403 },
    "SERVICE_UNAVAILABLE",
    503,
  ],
  [
    "network failure",
    new Error("DNS failed, credential=hidden"),
    "GITHUB_UNAVAILABLE",
    502,
  ],
  ["GitHub server failure", { status: 500 }, "GITHUB_UNAVAILABLE", 502],
]) {
  test(`maps ${label} to a safe API response`, async () => {
    const response = await createProfileResponse("kiimyjun", (username) =>
      loadPublicProfile(username, async () => {
        throw failure;
      }),
    );
    const body = await response.json();
    assert.equal(response.status, status);
    assert.equal(body.error.code, code);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("retry-after"), null);
    assert.doesNotMatch(
      JSON.stringify(body),
      /credential|hidden|DNS|stack|Authorization/,
    );
  });
}

for (const [label, failure, retry] of [
  [
    "explicit Retry-After",
    { status: 429, response: { headers: { "retry-after": "120" } } },
    120,
  ],
  [
    "secondary limit without headers",
    { status: 403, message: "You have exceeded a secondary rate limit" },
    60,
  ],
  [
    "invalid retry header",
    { status: 429, response: { headers: { "retry-after": "Infinity" } } },
    60,
  ],
  [
    "negative retry header",
    { status: 429, response: { headers: { "retry-after": "-1" } } },
    60,
  ],
]) {
  test(`rate limiting honors ${label}`, async () => {
    const response = await createProfileResponse("kiimyjun", (username) =>
      loadPublicProfile(username, async () => {
        throw failure;
      }),
    );
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("retry-after"), String(retry));
    assert.equal((await response.json()).error.retryAfterSeconds, retry);
  });
}

test("primary rate limits use the reset timestamp", async () => {
  const reset = Math.floor(Date.now() / 1000) + 180;
  const response = await createProfileResponse("kiimyjun", (username) =>
    loadPublicProfile(username, async () => {
      throw {
        status: 403,
        response: {
          headers: {
            "x-ratelimit-remaining": "0",
            "x-ratelimit-reset": String(reset),
          },
        },
      };
    }),
  );
  assert.equal(response.status, 429);
  const retry = Number(response.headers.get("retry-after"));
  assert.ok(retry >= 178 && retry <= 180);
});

test("unexpected failures cannot expose server error details", async () => {
  const response = await createProfileResponse("kiimyjun", async () => {
    throw new Error("database password=hidden");
  });
  assert.equal(response.status, 500);
  const body = await response.json();
  assert.equal(body.error.code, "INTERNAL_ERROR");
  assert.doesNotMatch(JSON.stringify(body), /database|password|hidden|stack/);
});

test("success responses normalize the cache lookup key and avoid browser caching", async () => {
  const lookup = mock.fn((username) =>
    loadPublicProfile(username, async () => ({ data: user })),
  );
  const response = await createProfileResponse(" @KIIMYJUN ", lookup);
  assert.equal(lookup.mock.calls[0].arguments[0], "kiimyjun");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).profile.username, "KiimyJun");
});

test("known failures preserve their public error code", async () => {
  const response = await createProfileResponse("github", async () => {
    throw new GitHubApiError("ORGANIZATION_NOT_SUPPORTED");
  });
  assert.equal(response.status, 422);
  assert.equal(
    (await response.json()).error.code,
    "ORGANIZATION_NOT_SUPPORTED",
  );
});
