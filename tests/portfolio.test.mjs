import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { load } from "cheerio";
import {
  createReadmeDocument,
  getDefaultSelections,
  readmeFilename,
  renderReadmeMarkdown,
  renderReadmeSvg,
} from "../src/lib/github/portfolio.ts";
import { createPortfolioResponse } from "../src/lib/server/github/portfolio-service.ts";
import { GitHubApiError } from "../src/lib/server/github/errors.ts";

function pr(number, overrides = {}) {
  return {
    id: `pr:community/project#${number}`,
    repository: "community/project",
    repositoryUrl: "https://github.com/community/project",
    number,
    title: `Contribution ${number}`,
    kind: "pr",
    status: "merged",
    merged: true,
    url: `https://github.com/community/project/pull/${number}`,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-02T00:00:00Z",
    mergedAt: "2026-12-02T00:00:00Z",
    ...overrides,
  };
}

function portfolio(items = [pr(1), pr(2), pr(3)]) {
  return {
    username: "KiimyJun",
    prs: {
      items,
      coverage: {
        status: "complete",
        matchedCount: items.length,
        collectedCount: items.length,
        limit: 200,
        incompleteResults: false,
        omittedCount: 0,
        fetchedAt: "2026-12-03T00:00:00Z",
      },
    },
  };
}

function document(data = portfolio()) {
  return createReadmeDocument(
    data,
    getDefaultSelections(data),
    "Open Source Contributions",
  );
}

test("default selection prefers three merged PRs and falls back to other PR states", () => {
  const data = portfolio([
    pr(1, { status: "open", merged: false }),
    pr(2),
    pr(3),
    pr(4),
    pr(5),
  ]);
  assert.deepEqual(
    getDefaultSelections(data).map((item) => item.id),
    [pr(2).id, pr(3).id, pr(4).id],
  );
  assert.equal(
    getDefaultSelections(portfolio([pr(1, { merged: false, status: "open" })]))
      .length,
    1,
  );
  assert.deepEqual(getDefaultSelections(portfolio([])), []);
});

test("rejects empty, excessive, duplicate, missing and non-PR selections", () => {
  const data = portfolio(Array.from({ length: 7 }, (_, i) => pr(i + 1)));
  const selected = data.prs.items.map((item) => ({
    id: item.id,
    title: item.title,
    description: "",
  }));
  for (const selections of [
    [],
    selected,
    [selected[0], selected[0]],
    [{ ...selected[0], id: "unknown" }],
  ]) {
    assert.throws(() => createReadmeDocument(data, selections, "Title"));
  }
  assert.throws(() =>
    createReadmeDocument(
      portfolio([pr(1, { kind: "issue" })]),
      [selected[0]],
      "Title",
    ),
  );
  assert.equal(
    createReadmeDocument(data, selected.slice(0, 6), "Title").entries.length,
    6,
  );
});

test("unavailable sources, malformed accounts, dates and repository links cannot be exported", () => {
  for (const mutate of [
    (data) => {
      data.username = "../invalid";
    },
    (data) => {
      data.prs.coverage.status = "unavailable";
    },
    (data) => {
      data.prs.coverage.fetchedAt = null;
    },
    (data) => {
      data.prs.coverage.fetchedAt = "invalid";
    },
    (data) => {
      data.prs.items[0].repository = "org/repo/../../evil";
    },
    (data) => {
      data.prs.items[0].number = -1;
    },
  ]) {
    const data = portfolio();
    mutate(data);
    assert.throws(() => document(data));
  }
});

test("edits and ordering change the export while source metadata and canonical PR URLs remain intact", () => {
  const data = portfolio([pr(1, { url: "javascript:alert(1)" }), pr(2)]);
  const selected = getDefaultSelections(data).reverse();
  selected[1] = {
    ...selected[1],
    title: "음성 재생 개선",
    description: "중단한 음성이 다시 재생되는 문제를 수정했어요.",
  };
  const value = createReadmeDocument(data, selected, "나의 기여");
  assert.equal(value.username, "kiimyjun");
  assert.equal(value.entries[0].number, 2);
  assert.equal(value.entries[1].title, "음성 재생 개선");
  assert.equal(
    value.entries[1].url,
    "https://github.com/community/project/pull/1",
  );
  assert.equal(data.prs.items[0].title, "Contribution 1");
  assert.equal(value.fetchedAt, "2026-12-03T00:00:00Z");
  assert.match(renderReadmeMarkdown(value), /음성 재생 개선/);
});

test("handles empty titles, multiline text, Unicode and bounded editing without breaking XML", () => {
  const data = portfolio([pr(1, { title: "원래 제목" })]);
  const value = createReadmeDocument(
    data,
    [
      {
        id: pr(1).id,
        title: "  \n  ",
        description: "첫 줄\n둘째 줄\t추가 설명",
      },
    ],
    " ",
  );
  assert.equal(value.heading, "Open Source Contributions");
  assert.equal(value.entries[0].title, "원래 제목");
  assert.equal(value.entries[0].description, "첫 줄 둘째 줄 추가 설명");
  const unicode = createReadmeDocument(
    data,
    [{ id: pr(1).id, title: "🚀".repeat(130), description: "한".repeat(200) }],
    "포트폴리오",
  );
  assert.equal(Array.from(unicode.entries[0].title).length, 120);
  assert.equal(unicode.entries[0].description.length, 140);
  assert.equal(renderReadmeSvg(unicode).isWellFormed(), true);
});

test("SVG counts only selected projects and PRs, treating merged PRs as a subset", () => {
  const data = portfolio([
    pr(1),
    pr(2),
    pr(3, { repository: "another/project", status: "closed", merged: false }),
    pr(4),
  ]);
  const selected = getDefaultSelections(data)
    .slice(0, 1)
    .concat({ id: pr(3).id, title: pr(3).title, description: "" });
  const value = createReadmeDocument(data, selected, "Contributions");
  const $ = load(renderReadmeSvg(value), { xml: true });
  assert.match($("desc").text(), /Projects: 2\. PRs: 2\. Merged PRs: 1\./);
  assert.match($("svg").text(), /Selected PRs only/);
  assert.match($("svg").text(), /Static export/);
  assert.equal($("rect[height='164']").length, 2);
  assert.equal($("svg").attr("height"), "666");
  assert.match($("svg").text(), /Closed/);
});

test("unknown merge metadata stays unknown and partial source scope remains visible in both outputs", () => {
  const data = portfolio([pr(1, { merged: null, status: "closed" })]);
  data.prs.coverage.status = "partial";
  const value = document(data);
  assert.match(
    load(renderReadmeSvg(value), { xml: true })("desc").text(),
    /Merged PRs: —/,
  );
  assert.match(renderReadmeSvg(value), /Merge unknown/);
  assert.match(renderReadmeSvg(value), /Partial collection/);
  assert.match(renderReadmeMarkdown(value), /Merge unknown/);
  assert.match(renderReadmeMarkdown(value), /Partial source collection/);
});

test("untrusted titles and explanations stay text in SVG and Markdown", () => {
  const data = portfolio();
  const value = createReadmeDocument(
    data,
    [
      {
        id: pr(1).id,
        title: '<script>alert("x")</script> [link](javascript:evil)',
        description:
          '<image href="https://evil.example" onload="bad()" /> & text',
      },
    ],
    '<svg onload="bad()">',
  );
  const svg = renderReadmeSvg(value);
  const $ = load(svg, { xml: true });
  assert.equal($("script, image, foreignObject, a").length, 0);
  assert.equal($("[onload], [href]").length, 0);
  assert.match($("text").text(), /<script>alert/);
  assert.match(svg, /&lt;script&gt;/);
  const code = renderReadmeMarkdown(value);
  assert.doesNotMatch(code, /<script>|<image|<svg|\]\(javascript:/);
  assert.match(code, /https:\/\/github\.com\/community\/project\/pull\/1/);
});

test("long image text is shortened while Markdown retains the full edited description", () => {
  const data = portfolio();
  const description = "한글과 영어 Words ".repeat(8);
  const value = createReadmeDocument(
    data,
    [{ id: pr(1).id, title: "W".repeat(120), description }],
    "Title",
  );
  const svg = renderReadmeSvg(value);
  assert.match(svg, /…/);
  assert.equal(svg.includes(value.entries[0].title), false);
  assert.equal(
    renderReadmeMarkdown(value).includes(value.entries[0].title),
    true,
  );
  assert.equal(
    renderReadmeMarkdown(value).includes(value.entries[0].description),
    true,
  );
});

test("README uses an uploadable relative asset path and independent original PR links", () => {
  const value = document();
  const code = renderReadmeMarkdown(value);
  assert.equal(readmeFilename(" @KIIMYJUN "), "contribfolio-kiimyjun.svg");
  assert.throws(() => readmeFilename("../bad"));
  assert.match(code, /\]\(\.\/assets\/contribfolio-kiimyjun\.svg\)/);
  assert.match(
    code,
    /<details>\n<summary>Selected pull requests<\/summary>\n\n/,
  );
  assert.equal(
    (code.match(/https:\/\/github\.com\/community\/project\/pull\//g) ?? [])
      .length,
    3,
  );
  assert.doesNotMatch(
    code,
    /localhost|127\.0\.0\.1|data:image|GITHUB_TOKEN|javascript:|<iframe|<script/,
  );
});

test("portfolio API rejects malformed input and all query parameters before accessing cached data", async () => {
  const lookup = mock.fn();
  assert.equal(
    (await createPortfolioResponse("../invalid", new URLSearchParams(), lookup))
      .status,
    400,
  );
  for (const query of ["page=2", "kind=all", "token=secret", "page=1&page=2"]) {
    const response = await createPortfolioResponse(
      "kiimyjun",
      new URLSearchParams(query),
      lookup,
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, "INVALID_QUERY");
  }
  assert.equal(lookup.mock.callCount(), 0);
});

test("portfolio API normalizes the cache key, disables browser caching and preserves safe failures", async () => {
  const lookup = mock.fn(async () => portfolio());
  const success = await createPortfolioResponse(
    " @KIIMYJUN ",
    new URLSearchParams(),
    lookup,
  );
  assert.equal(success.status, 200);
  assert.equal(lookup.mock.calls[0].arguments[0], "kiimyjun");
  assert.equal(success.headers.get("cache-control"), "no-store");
  assert.equal((await success.json()).portfolio.prs.items.length, 3);
  for (const [error, status, code] of [
    [new GitHubApiError("GITHUB_RATE_LIMITED", 90), 429, "GITHUB_RATE_LIMITED"],
    [
      new GitHubApiError("ORGANIZATION_NOT_SUPPORTED"),
      422,
      "ORGANIZATION_NOT_SUPPORTED",
    ],
    [new GitHubApiError("USER_NOT_FOUND"), 404, "USER_NOT_FOUND"],
    [new Error("Authorization secret credential"), 500, "INTERNAL_ERROR"],
  ]) {
    const response = await createPortfolioResponse(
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
      /Authorization|secret|credential/,
    );
  }
});
