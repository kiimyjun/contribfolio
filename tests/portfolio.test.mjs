import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { load } from "cheerio";
import {
  createReadmeDocument,
  getDefaultSelections,
  parseContributionId,
  parsePublicIssueUrl,
  pruneIssueSelections,
  selectionFor,
} from "../src/lib/github/portfolio.ts";
import { encodeReadmeConfig } from "../src/lib/github/readme-config.ts";
import {
  contributionStatus,
  getReadmeFragments,
  getRepositoryCards,
  renderReadmeMarkdown,
  renderReadmeSvg,
} from "../src/lib/github/readme-renderer.ts";
import { createPortfolioResponse } from "../src/lib/server/github/portfolio-service.ts";
import { GitHubApiError } from "../src/lib/server/github/errors.ts";
import { pr, issue, portfolio, document } from "./portfolio-fixtures.mjs";

const site = "https://contribfolio.example";
function code(value) {
  return renderReadmeMarkdown(
    value,
    site,
    encodeReadmeConfig({
      heading: value.heading,
      selections: value.entries.map((item) => ({
        id: item.id,
        title: item.title,
        description: item.description,
      })),
    }),
  );
}

test("default selection prefers three merged PRs and falls back without inventing activity", () => {
  assert.deepEqual(
    getDefaultSelections(
      portfolio([
        pr(1, { merged: false, status: "open" }),
        pr(2),
        pr(3),
        pr(4),
        pr(5),
      ]),
    ).map((item) => item.id),
    [pr(2).id, pr(3).id, pr(4).id],
  );
  assert.equal(
    getDefaultSelections(portfolio([pr(1, { merged: false, status: "open" })]))
      .length,
    1,
  );
  assert.deepEqual(getDefaultSelections(portfolio([])), []);
});

test("groups same repository case insensitively and keeps identically named repositories separate", () => {
  const data = portfolio(
    [
      pr(1),
      pr(2, { repository: "Community/Project" }),
      pr(3, { repository: "another/project" }),
    ],
    [issue(101)],
  );
  const value = document(data, [...data.prs.items, ...data.issues.items]);
  assert.equal(value.groups.length, 2);
  assert.equal(value.groups[0].prs.length, 2);
  assert.equal(value.groups[0].issues.length, 1);
  assert.deepEqual(
    value.groups.map((group) => group.name),
    ["project", "project"],
  );
  assert.notEqual(value.groups[0].url, value.groups[1].url);
});

test("allows six PRs plus six issues, rejects missing, duplicate, excessive or unrelated selections", () => {
  const data = portfolio(
    Array.from({ length: 7 }, (_, i) => pr(i + 1)),
    Array.from({ length: 7 }, (_, i) => issue(i + 101)),
  );
  const selections = [
    ...data.prs.items.slice(0, 6),
    ...data.issues.items.slice(0, 6),
  ].map(selectionFor);
  assert.equal(
    createReadmeDocument(data, selections, "Title").entries.length,
    12,
  );
  for (const entries of [
    [],
    [selectionFor(issue(101))],
    [...data.prs.items.map(selectionFor)],
    [selections[0], selections[0]],
    [{ ...selections[0], id: "pr:community/project#9999" }],
    [selections[0], ...data.issues.items.map(selectionFor)],
  ])
    assert.throws(() => createReadmeDocument(data, entries, "Title"));
  const unrelated = issue(99, { repository: "elsewhere/repo" });
  assert.throws(() =>
    document(portfolio([pr(1)], [unrelated]), [pr(1), unrelated]),
  );
  assert.deepEqual(pruneIssueSelections([selectionFor(issue(101))]), []);
});

test("unavailable or malformed public sources cannot be exported", () => {
  for (const mutate of [
    (data) => {
      data.username = "../bad";
    },
    (data) => {
      data.prs.coverage.status = "unavailable";
    },
    (data) => {
      data.prs.coverage.fetchedAt = null;
    },
    (data) => {
      data.prs.items[0].repository = "org/repo/../../bad";
    },
    (data) => {
      data.prs.items[0].kind = "issue";
    },
  ]) {
    const data = portfolio();
    mutate(data);
    assert.throws(() => document(data, data.prs.items));
  }
});

test("retains edits, order, Unicode and canonical original links without changing source", () => {
  const data = portfolio([pr(1, { url: "javascript:bad" }), pr(2)]);
  const selections = getDefaultSelections(data).reverse();
  selections[1] = {
    ...selections[1],
    title: "음성 재생 개선",
    description: "첫 줄\n둘째 줄\t추가 설명",
  };
  const value = createReadmeDocument(data, selections, "나의 기여");
  assert.equal(value.groups[0].prs[0].number, 2);
  assert.equal(value.entries[1].description, "첫 줄 둘째 줄 추가 설명");
  assert.equal(
    value.entries[1].url,
    "https://github.com/community/project/pull/1",
  );
  assert.equal(data.prs.items[0].title, "Contribution 1");
  const unicode = createReadmeDocument(
    data,
    [{ id: pr(1).id, title: "🚀".repeat(130), description: "한".repeat(200) }],
    " ",
  );
  assert.equal(Array.from(unicode.entries[0].title).length, 120);
  assert.equal(unicode.entries[0].description.length, 140);
  assert.equal(renderReadmeSvg(unicode).isWellFormed(), true);
  assert.equal(unicode.heading, "Open Source Contributions");
});

test("shows purple merge icons only for verified merged PRs and preserves other states", () => {
  const data = portfolio(
    [
      pr(1),
      pr(2, { merged: false, status: "closed" }),
      pr(3, { merged: false, status: "open" }),
      pr(4, { merged: null, status: "closed" }),
    ],
    [issue(101, { status: "closed" })],
  );
  const value = document(data, [...data.prs.items, ...data.issues.items]);
  const fragments = getReadmeFragments(value);
  const merged = load(fragments.find((item) => item.entry === pr(1).id).svg, {
    xml: true,
  });
  assert.equal(merged('g[data-status="Merged"]').attr("fill"), "#8250df");
  assert.match(merged("text").text(), /Merged/);
  for (const item of fragments.filter(
    (item) => item.entry && item.entry !== pr(1).id,
  ))
    assert.doesNotMatch(item.svg, /#8250df/);
  assert.equal(contributionStatus(data.prs.items[1]), "Closed PR");
  assert.equal(contributionStatus(data.prs.items[3]), "Merge unknown");
  assert.equal(contributionStatus(data.issues.items[0]), "Closed issue");
  assert.match(
    load(fragments[0].svg, { xml: true })("text").text(),
    /— merged/,
  );
});

test("uses monochrome cards, shows only repository names and maintains selected scope", () => {
  const value = document(portfolio([pr(1), pr(2)], [issue(101)]), [
    pr(1),
    pr(2),
    issue(101),
  ]);
  const svg = renderReadmeSvg(value);
  const $ = load(svg, { xml: true });
  assert.doesNotMatch($.text(), /community\//);
  assert.doesNotMatch(svg, /#81e5b3|#0a1017|#111b26/);
  assert.match($("desc").text(), /Projects: 1\. PRs: 2\. Issues: 1/);
  assert.equal(
    getReadmeFragments(value).filter((item) => item.part === "repository")
      .length,
    1,
  );
  assert.equal(getReadmeFragments(value).length, 4);
});

test("each repository, PR and issue image is wrapped in its own direct original link", () => {
  const value = document(portfolio([pr(1), pr(2)], [issue(101)]), [
    pr(1),
    pr(2),
    issue(101),
  ]);
  const markup = code(value);
  const $ = load(markup);
  const links = $("a:has(img)")
    .toArray()
    .map((element) => $(element).attr("href"));
  assert.deepEqual(links, [
    "https://github.com/community/project",
    "https://github.com/community/project/pull/1",
    "https://github.com/community/project/pull/2",
    "https://github.com/community/project/issues/101",
  ]);
  assert.ok(
    $("img")
      .toArray()
      .every((element) =>
        $(element)
          .attr("src")
          .startsWith(site + "/api/github/users/kiimyjun/card?"),
      ),
  );
  assert.doesNotMatch(
    $("img")
      .map((_, element) => $(element).attr("alt"))
      .get()
      .join(" "),
    /community\//,
  );
  assert.doesNotMatch(
    markup,
    /localhost|127\.0\.0\.1|\.\/assets|data:image|GITHUB_TOKEN/,
  );
});

test("untrusted text remains text in images and generated README, with no executable SVG content", () => {
  const data = portfolio();
  const value = createReadmeDocument(
    data,
    [
      {
        id: pr(1).id,
        title: '<script>alert("x")</script> [link](javascript:bad)',
        description:
          '<image href="https://evil.example" onload="bad()" /> & text',
      },
    ],
    '<svg onload="bad()">',
  );
  for (const fragment of getReadmeFragments(value)) {
    const $ = load(fragment.svg, { xml: true });
    assert.equal($("script,image,foreignObject,a,[onload],[href]").length, 0);
  }
  const markup = code(value);
  assert.doesNotMatch(markup, /<script>|<image|<svg/);
  assert.equal(
    load(markup)("[href^='javascript:'],[src^='javascript:']").length,
    0,
  );
  assert.match(markup, /&lt;script&gt;/);
});

test("shortens long preview text and keeps full edited content in README details", () => {
  const data = portfolio();
  data.prs.coverage.status = "partial";
  const value = createReadmeDocument(
    data,
    [
      {
        id: pr(1).id,
        title: "W".repeat(120),
        description: "한글과 영어 Words ".repeat(8),
      },
    ],
    "Title",
  );
  assert.match(renderReadmeSvg(value), /…/);
  assert.match(renderReadmeSvg(value), /Partial collection/);
  assert.equal(code(value).includes(value.entries[0].description), true);
});

test("parses canonical IDs and public issue URLs, rejecting unsafe or malformed targets", () => {
  assert.deepEqual(
    parsePublicIssueUrl(
      "https://github.com/Community/Project/issues/123#comment",
    ),
    { repository: "community/project", number: 123 },
  );
  for (const value of [
    "https://github.com/org/repo/pull/1",
    "https://github.com.evil/org/repo/issues/1",
    "http://github.com/org/repo/issues/1",
    "https://u@github.com/org/repo/issues/1",
    "https://github.com/org/repo/issues/0",
  ])
    assert.throws(() => parsePublicIssueUrl(value));
  for (const value of [
    "pr:org/repo#-1",
    "review:org/repo#1",
    "pr:org/repo/extra#1",
    "issue:org/repo#9007199254740992",
  ])
    assert.throws(() => parseContributionId(value));
});

test("portfolio API validates input before lookup, normalizes usernames and redacts failures", async () => {
  const lookup = mock.fn(async () => portfolio());
  for (const query of ["page=2", "token=secret", "page=1&page=2"])
    assert.equal(
      (
        await createPortfolioResponse(
          "kiimyjun",
          new URLSearchParams(query),
          lookup,
        )
      ).status,
      400,
    );
  assert.equal(
    (await createPortfolioResponse("../bad", new URLSearchParams(), lookup))
      .status,
    400,
  );
  assert.equal(lookup.mock.callCount(), 0);
  const success = await createPortfolioResponse(
    " @KIIMYJUN ",
    new URLSearchParams(),
    lookup,
  );
  assert.equal(success.status, 200);
  assert.equal(success.headers.get("cache-control"), "no-store");
  assert.equal(lookup.mock.calls[0].arguments[0], "kiimyjun");
  assert.equal((await success.json()).portfolio.issues.items.length, 1);
  for (const [error, status] of [
    [new GitHubApiError("GITHUB_RATE_LIMITED", 90), 429],
    [new Error("Authorization secret"), 500],
  ]) {
    const response = await createPortfolioResponse(
      "kiimyjun",
      new URLSearchParams(),
      async () => {
        throw error;
      },
    );
    assert.equal(response.status, status);
    assert.equal(
      response.headers.get("retry-after"),
      status === 429 ? "90" : null,
    );
    assert.doesNotMatch(
      JSON.stringify(await response.json()),
      /Authorization|secret/,
    );
  }
});

test("wraps long English titles at word boundaries without losing text", () => {
  const title =
    "Support reliable speech cancellation when initialization is delayed and long text playback starts in the background.";
  const data = portfolio([pr(1, { title })], []);
  const fragment = getReadmeFragments(document(data))[1];
  const $ = load(fragment.svg, { xml: true });
  const titleLines = $('text[font-size="15"]')
    .toArray()
    .map((element) => $(element).text());
  assert.equal(titleLines.length, 2);
  assert.equal(titleLines.join(" "), title);
});

test("groups each repository into one compact card with every selected item as a row", () => {
  const data = portfolio(
    [
      pr(1),
      pr(2, { merged: false, status: "closed" }),
      pr(3, { merged: false, status: "open" }),
      pr(4, { repository: "another/project" }),
    ],
    [issue(101), issue(102, { status: "closed" })],
  );
  const value = document(data, [...data.prs.items, ...data.issues.items]);
  const cards = getRepositoryCards(value);
  assert.deepEqual(
    cards.map((card) => card.repository),
    ["community/project", "another/project"],
  );
  const $ = load(cards[0].svg, { xml: true });
  assert.equal($("svg").length, 1);
  assert.deepEqual(
    $("g[data-status]")
      .map((_, element) => [
        [$(element).attr("data-status"), $(element).attr("fill")],
      ])
      .get(),
    [
      ["Merged", "#8250df"],
      ["Closed PR", "#59636e"],
      ["Open PR", "#1a7f37"],
      ["Open issue", "#1a7f37"],
      ["Closed issue", "#59636e"],
    ],
  );
  assert.match($("svg").text(), /3 PRs · 1 merged · 2 related issues/);
  assert.doesNotMatch($("svg").text(), /community\//);
  assert.match(cards[0].alt, /^project · 3 PRs/);
  assert.equal(
    cards[1].targetUrl,
    "https://github.com/another/project/pulls?q=is%3Apr%20author%3Akiimyjun",
  );
});

test("compact cards stay much shorter than one image per contribution", () => {
  const prs = Array.from({ length: 6 }, (_, index) => pr(index + 1));
  const value = document(portfolio(prs, []), prs);
  const grouped = getRepositoryCards(value).reduce(
    (sum, card) => sum + card.height,
    0,
  );
  const split = getReadmeFragments(value).reduce(
    (sum, fragment) => sum + fragment.height + 5,
    0,
  );
  assert.equal(grouped, 52 + 6 * 40 + 4);
  assert.ok(grouped < split * 0.6, `${grouped} vs ${split}`);
  const described = document(portfolio([pr(1)], []), [pr(1)]);
  described.groups[0].prs[0].description = "한 줄 설명";
  assert.equal(getRepositoryCards(described)[0].height, 52 + 58 + 4);
});

test("compact rows keep long or untrusted text on one escaped line", () => {
  const value = createReadmeDocument(
    portfolio([pr(1)], []),
    [
      {
        id: pr(1).id,
        title: '<script>alert("x")</script> ' + "W".repeat(120),
        description: '<image href="https://evil.example" onload="bad()" />',
      },
    ],
    "Title",
  );
  const [card] = getRepositoryCards(value);
  const $ = load(card.svg, { xml: true });
  assert.equal($("script,image,foreignObject,a,[onload],[href]").length, 0);
  const title = $('text[font-size="14"]');
  assert.equal(title.length, 1);
  assert.match(title.text(), /^<script>.*…$/);
  assert.equal(card.svg.isWellFormed(), true);
});
