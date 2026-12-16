import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { load } from "cheerio";
import {
  decodeReadmeConfig,
  encodeReadmeConfig,
  publicSiteOrigin,
  resolveReadmeSiteOrigin,
  README_CONFIG_LIMIT,
} from "../src/lib/github/readme-config.ts";
import {
  createReadmeDocument,
  selectionFor,
} from "../src/lib/github/portfolio.ts";
import {
  getReadmeFragments,
  renderReadmeMarkdown,
} from "../src/lib/github/readme-renderer.ts";
import { createReadmeCardResponse } from "../src/lib/server/github/readme-card-service.ts";
import { GitHubApiError } from "../src/lib/server/github/errors.ts";
import { pr, issue, portfolio } from "./portfolio-fixtures.mjs";

function params(items = [pr(1)], extra = {}) {
  const config = encodeReadmeConfig({
    heading: "기여 기록 🚀",
    selections: items.map(selectionFor),
  });
  return new URLSearchParams({
    config,
    part: "entry",
    entry: items[0].id,
    ...extra,
  });
}
const unavailable = async () => {
  throw new GitHubApiError("CONTRIBUTION_NOT_FOUND");
};

test("sharing configuration roundtrips Unicode and bounded public selections without a database", () => {
  const config = {
    heading: "나의 기여 🚀",
    selections: [
      { ...selectionFor(pr(1)), description: "수정한 문제 & 설명" },
      selectionFor(issue(101)),
    ],
  };
  const token = encodeReadmeConfig(config);
  assert.match(token, /^[a-zA-Z\d_-]+$/);
  assert.deepEqual(decodeReadmeConfig(token), config);
  assert.ok(token.length < README_CONFIG_LIMIT);
});

test("configuration rejects malformed encodings, oversized payloads, duplicates and unrelated issues", () => {
  for (const token of [
    "",
    "!not-base64!",
    "a",
    "a".repeat(README_CONFIG_LIMIT + 1),
    btoa('{"bad":1}'),
  ])
    assert.throws(() => decodeReadmeConfig(token));
  for (const selections of [
    [],
    [selectionFor(issue(101))],
    [selectionFor(pr(1)), selectionFor(pr(1))],
    [
      selectionFor(pr(1)),
      selectionFor(issue(101, { repository: "another/repo" })),
    ],
  ])
    assert.throws(() => encodeReadmeConfig({ heading: "Title", selections }));
  const large = Array.from({ length: 6 }, (_, index) => ({
    ...selectionFor(pr(index + 1)),
    title: "한".repeat(120),
    description: "글".repeat(140),
  }));
  assert.throws(
    () => encodeReadmeConfig({ heading: "Title", selections: large }),
    /너무 길어요/,
  );
});

test("share addresses require public HTTPS roots rather than localhost, IPs or credentials", () => {
  assert.equal(
    publicSiteOrigin(" https://contribfolio.example/ "),
    "https://contribfolio.example",
  );
  for (const value of [
    "http://contribfolio.example",
    "https://localhost",
    "https://foo.localhost",
    "https://127.0.0.1",
    "https://192.168.1.5",
    "https://[::1]",
    "https://u:p@contribfolio.example",
    "https://contribfolio.example/path",
    "https://contribfolio.example?token=secret",
    "javascript:bad",
  ])
    assert.equal(publicSiteOrigin(value), null, value);
});

test("card requests reject invalid or duplicate parameters and unselected targets before upstream access", async () => {
  const lookup = mock.fn();
  const issues = mock.fn();
  const prs = mock.fn();
  const cases = [
    new URLSearchParams(),
    params([pr(1)], { part: "bad" }),
    params([pr(1)], { entry: pr(999).id }),
    params([pr(1)], { part: "repository", repository: "community/project" }),
    params([pr(1)], { repository: "" }),
    params([pr(1)], { secret: "hidden" }),
    params([pr(1, { repository: "kiimyjun/own" })]),
  ];
  const duplicate = params();
  duplicate.append("config", duplicate.get("config"));
  cases.push(duplicate);
  for (const query of cases) {
    const response = await createReadmeCardResponse(
      "kiimyjun",
      query,
      lookup,
      issues,
      prs,
    );
    assert.equal(response.status, 400, query.toString());
    assert.equal((await response.json()).error.code, "INVALID_QUERY");
  }
  assert.equal(lookup.mock.callCount(), 0);
  assert.equal(issues.mock.callCount(), 0);
  assert.equal(prs.mock.callCount(), 0);
});

test("returns standalone SVG and safe cache headers matching the selected source state", async () => {
  const lookup = mock.fn(async () => portfolio());
  const response = await createReadmeCardResponse(
    " @KIIMYJUN ",
    params(),
    lookup,
    unavailable,
    unavailable,
  );
  assert.equal(response.status, 200);
  assert.equal(lookup.mock.calls[0].arguments[0], "kiimyjun");
  assert.match(response.headers.get("content-type"), /image\/svg\+xml/);
  assert.match(response.headers.get("cache-control"), /s-maxage=300/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("content-security-policy"), /sandbox/);
  const $ = load(await response.text(), { xml: true });
  assert.equal($("svg").length, 1);
  assert.equal($('g[data-status="Merged"]').attr("fill"), "#8250df");
  assert.equal(response.headers.get("content-disposition"), "inline");
  assert.equal($("script,image,foreignObject,a").length, 0);
});

test("merged cards use the exact official GitHub Octicon without a replacement stroke drawing", async () => {
  const reference = load(
    readFileSync(
      new URL("./fixtures/git-merge-16.svg", import.meta.url),
      "utf8",
    ),
    { xml: true },
  );
  const response = await createReadmeCardResponse(
    "kiimyjun",
    params(),
    async () => portfolio(),
    unavailable,
    unavailable,
  );
  assert.equal(response.status, 200);
  const $ = load(await response.text(), { xml: true });
  const icon = $('g[data-octicon="git-merge"]');
  assert.equal(icon.length, 1);
  assert.deepEqual(
    icon
      .find("path")
      .map((_, element) => $(element).attr("d"))
      .get(),
    reference("path")
      .map((_, element) => reference(element).attr("d"))
      .get(),
  );
  assert.equal(icon.attr("fill"), "#8250df");
  assert.equal(icon.attr("stroke"), undefined);
  assert.equal(icon.find("circle").length, 0);
});

test("copied README code embeds the same card images as the preview through public URLs without downloading assets", async () => {
  const data = portfolio(
    [
      pr(1),
      pr(2, { merged: false, status: "open" }),
      pr(3, { repository: "another/project" }),
    ],
    [issue(101)],
  );
  const selections = [...data.prs.items, ...data.issues.items].map(
    selectionFor,
  );
  selections[0].description = "한글과 영어 & 설명";
  const heading = "My Open Source Contributions";
  const document = createReadmeDocument(data, selections, heading);
  const config = encodeReadmeConfig({ heading, selections });
  const fragments = getReadmeFragments(document);
  const $ = load(
    renderReadmeMarkdown(document, "https://contribfolio.example", config),
  );
  const images = $("a > img").toArray();
  assert.equal(images.length, fragments.length);
  assert.equal($("a[download],script,svg").length, 0);
  for (const [index, element] of images.entries()) {
    const image = $(element);
    const url = new URL(image.attr("src"));
    assert.equal(url.origin, "https://contribfolio.example");
    assert.equal(url.pathname, "/api/github/users/kiimyjun/card");
    assert.equal(image.parent().attr("href"), fragments[index].targetUrl);
    const response = await createReadmeCardResponse(
      "kiimyjun",
      url.searchParams,
      async () => data,
      unavailable,
      unavailable,
    );
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /image\/svg\+xml/);
    assert.equal(response.headers.get("content-disposition"), "inline");
    assert.equal(await response.text(), fragments[index].svg);
  }
});

test("share URLs prefer the configured or Vercel production domain over a preview deployment", () => {
  const requestOrigin = "https://contribfolio-preview.example";
  assert.equal(
    resolveReadmeSiteOrigin({
      configuredUrl: "https://contribfolio.example",
      productionHostname: "contribfolio.vercel.app",
      requestOrigin,
    }),
    "https://contribfolio.example",
  );
  assert.equal(
    resolveReadmeSiteOrigin({
      productionHostname: "contribfolio.vercel.app",
      requestOrigin,
    }),
    "https://contribfolio.vercel.app",
  );
  assert.equal(resolveReadmeSiteOrigin({ requestOrigin }), requestOrigin);
  assert.equal(
    resolveReadmeSiteOrigin({ requestOrigin: "http://localhost:3000" }),
    null,
  );
  assert.equal(
    resolveReadmeSiteOrigin({
      configuredUrl: "https://user:password@invalid.example",
      productionHostname: "contribfolio.vercel.app",
    }),
    "https://contribfolio.vercel.app",
  );
});

test("repository headers show grouped selected counts while omitting owner display", async () => {
  const data = portfolio([pr(1), pr(2)], [issue(101)]);
  const query = params([...data.prs.items, ...data.issues.items], {
    part: "repository",
    repository: "community/project",
  });
  query.delete("entry");
  const response = await createReadmeCardResponse(
    "kiimyjun",
    query,
    async () => data,
    unavailable,
    unavailable,
  );
  assert.equal(response.status, 200);
  const text = load(await response.text(), { xml: true })("svg").text();
  assert.match(text, /project/);
  assert.doesNotMatch(text, /community/);
  assert.match(text, /2 PRs  \/  2 merged  \/  1 related issue/);
});

test("manual public issues are resolved only within the requested repository and entry", async () => {
  const otherPr = pr(2, { repository: "another/repo" });
  const otherIssue = issue(102, { repository: "another/repo" });
  const data = portfolio([pr(1), otherPr], []);
  const issueLookup = mock.fn(async (repository, number) =>
    issue(number, { repository }),
  );
  const response = await createReadmeCardResponse(
    "kiimyjun",
    params([pr(1), issue(101), otherPr, otherIssue], { entry: issue(101).id }),
    async () => data,
    issueLookup,
    unavailable,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(
    issueLookup.mock.calls.map((call) => call.arguments),
    [["community/project", 101]],
  );
  assert.match(await response.text(), /Issue #101/);
});

test("selected PRs outside the latest search page are individually revalidated", async () => {
  const lookup = mock.fn(async (username, repository, number) =>
    pr(number, { repository, status: "closed", merged: false }),
  );
  const response = await createReadmeCardResponse(
    "kiimyjun",
    params([pr(999)]),
    async () => portfolio([], []),
    unavailable,
    lookup,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(lookup.mock.calls[0].arguments, [
    "kiimyjun",
    "community/project",
    999,
  ]);
  assert.match(await response.text(), /Closed PR/);
});

test("unavailable or private sources return errors instead of stale invented cards or leaked details", async () => {
  for (const [error, status, code] of [
    [new GitHubApiError("GITHUB_RATE_LIMITED", 60), 429, "GITHUB_RATE_LIMITED"],
    [new GitHubApiError("ISSUE_NOT_FOUND"), 404, "ISSUE_NOT_FOUND"],
    [new Error("Authorization credential secret"), 500, "INTERNAL_ERROR"],
  ]) {
    const response = await createReadmeCardResponse(
      "kiimyjun",
      params(),
      async () => {
        throw error;
      },
      unavailable,
      unavailable,
    );
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(
      response.headers.get("retry-after"),
      status === 429 ? "60" : null,
    );
    const body = await response.json();
    assert.equal(body.error.code, code);
    assert.doesNotMatch(
      JSON.stringify(body),
      /Authorization|credential|secret/,
    );
  }
});
