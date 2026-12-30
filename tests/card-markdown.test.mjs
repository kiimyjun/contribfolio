import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { load } from "cheerio";
import {
  decodeReadmeConfig,
  encodeReadmeConfig,
  README_IMAGE_URL_LIMIT,
} from "../src/lib/github/readme-config.ts";
import {
  createReadmeDocument,
  omitDefaultTitles,
  PORTFOLIO_DEFAULT_HEADING,
  selectionFor,
} from "../src/lib/github/portfolio.ts";
import {
  getRepositoryCards,
  renderCardMarkdown,
  renderReadmeSvg,
} from "../src/lib/github/readme-renderer.ts";
import { createReadmeCardResponse } from "../src/lib/server/github/readme-card-service.ts";
import { loadPublicIssue } from "../src/lib/server/github/public-issue-service.ts";
import { loadPublicPullRequest } from "../src/lib/server/github/public-pr-service.ts";
import { GitHubApiError } from "../src/lib/server/github/errors.ts";
import { pr, issue, portfolio } from "./portfolio-fixtures.mjs";

const site = "https://contribfolio.example";
// Copied from a workflow installed before the compact format existed.
const LEGACY_CONFIG =
  "WzEsIk9wZW4gU291cmNlIENvbnRyaWJ1dGlvbnMiLFtbInByOmphbWVzb25kaC9jaGltZXJhLXZvY2FsLXN5bnRoIzIzNyIsIlNwZWFrIGNhbmNlbGxhdGlvbiBmaXhlcyIsIiJdXV0";

const legacyToken = (heading, selections) =>
  Buffer.from(
    JSON.stringify([
      1,
      heading,
      selections.map((item) => [item.id, item.title, item.description]),
    ]),
  ).toString("base64url");
const payload = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const raw = (token) => JSON.parse(Buffer.from(token, "base64url").toString());
const missing = (code) => async () => {
  throw new GitHubApiError(code);
};
const missingPr = missing("CONTRIBUTION_NOT_FOUND");
const missingIssue = missing("ISSUE_NOT_FOUND");

function setup(prs, issues = [], { edits = {}, heading } = {}) {
  const data = portfolio(prs, issues);
  const selections = [...prs, ...issues].map((item) => ({
    ...selectionFor(item),
    ...edits[item.id],
  }));
  const title = heading ?? PORTFOLIO_DEFAULT_HEADING;
  return {
    data,
    selections: omitDefaultTitles(selections, [...prs, ...issues]),
    document: createReadmeDocument(data, selections, title),
  };
}
function imageUrls(markdown) {
  return [...markdown.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map(
    (match) => new URL(match[1]),
  );
}
function respond(
  params,
  data,
  { issueLookup = missingIssue, prLookup = missingPr } = {},
) {
  return createReadmeCardResponse(
    "kiimyjun",
    params,
    typeof data === "function" ? data : async () => data,
    issueLookup,
    prLookup,
  );
}
const query = (part, config, extra = {}) =>
  new URLSearchParams({ part, config, ...extra });

test("compact configuration stores only repositories, numbers and edited text", () => {
  const { selections } = setup(
    [pr(1), pr(2), pr(3, { repository: "another/project" })],
    [issue(101)],
    { edits: { [pr(2).id]: { description: "설명" } } },
  );
  const token = encodeReadmeConfig({
    heading: PORTFOLIO_DEFAULT_HEADING,
    selections,
  });
  assert.deepEqual(raw(token), [
    2,
    [
      ["community/project", [1, [2, "", "설명"]], [101]],
      ["another/project", [3]],
    ],
  ]);
  const full = [pr(1), pr(2), pr(3), pr(4)].map(selectionFor);
  assert.ok(
    encodeReadmeConfig({ heading: PORTFOLIO_DEFAULT_HEADING, selections })
      .length <
      legacyToken(PORTFOLIO_DEFAULT_HEADING, full).length / 2,
  );
});

test("compact configuration keeps custom text and orders repositories by their first PR", () => {
  const other = { repository: "another/project" };
  const selections = [
    { ...selectionFor(issue(7, other)), title: "먼저 고른 이슈" },
    { ...selectionFor(pr(1)), title: "" },
    { ...selectionFor(pr(2, other)), title: "제목 & <b>" },
  ];
  const decoded = decodeReadmeConfig(
    encodeReadmeConfig({ heading: "나의 기여 🚀", selections }),
  );
  assert.equal(decoded.heading, "나의 기여 🚀");
  assert.deepEqual(decoded.selections, [
    selections[1],
    selections[2],
    selections[0],
  ]);
  const data = portfolio([pr(1), pr(2, other)], [issue(7, other)]);
  assert.equal(
    renderReadmeSvg(createReadmeDocument(data, decoded.selections, "T")),
    renderReadmeSvg(createReadmeDocument(data, selections, "T")),
  );
});

test("configurations copied before the compact format still decode", () => {
  assert.deepEqual(decodeReadmeConfig(LEGACY_CONFIG), {
    heading: "Open Source Contributions",
    selections: [
      {
        id: "pr:jamesondh/chimera-vocal-synth#237",
        title: "Speak cancellation fixes",
        description: "",
      },
    ],
  });
});

test("existing repository and entry URLs return the same image for old and new configurations", async () => {
  const { data, selections } = setup([pr(1), pr(2)], [issue(101)], {
    edits: { [pr(1).id]: { title: "바꾼 제목", description: "설명" } },
  });
  const old = legacyToken("H", selections);
  const current = encodeReadmeConfig({ heading: "H", selections });
  for (const [part, extra] of [
    ["repository", { repository: "community/project" }],
    ["entry", { entry: pr(1).id }],
    ["entry", { entry: issue(101).id }],
  ]) {
    const [before, after] = await Promise.all(
      [old, current].map(async (config) => {
        const response = await respond(query(part, config, extra), data);
        assert.equal(response.status, 200);
        return response.text();
      }),
    );
    assert.equal(before, after);
  }
});

test("the whole portfolio is a single line of Markdown", () => {
  const { document, selections } = setup([pr(1)], [], { heading: "나의 기여" });
  const markdown = renderCardMarkdown(document, selections, site, "overview");
  assert.match(
    markdown,
    /^!\[Contributions\]\(https:\/\/contribfolio\.example\/api\/github\/users\/kiimyjun\/card\?part=overview&config=[\w-]+\)\n$/,
  );
  assert.equal(
    decodeReadmeConfig(imageUrls(markdown)[0].searchParams.get("config"))
      .heading,
    "나의 기여",
  );
});

test("each repository is one line that opens the author's PR list and carries only its own items", () => {
  const { document, selections } = setup(
    [pr(1), pr(2, { repository: "Another/my_repo.js" }), pr(3)],
    [issue(101)],
    { heading: "나의 기여" },
  );
  const markdown = renderCardMarkdown(document, selections, site, "linked");
  const lines = markdown.split("\n").filter(Boolean);
  assert.equal(lines.length, 2);
  assert.match(
    lines[0],
    /^\[!\[project\]\(https:\/\/contribfolio\.example\/api\/github\/users\/kiimyjun\/card\?part=grouped&repository=community\/project&config=[\w-]+\)\]\(https:\/\/github\.com\/community\/project\/pulls\?q=is%3Apr%20author%3Akiimyjun\)$/,
  );
  assert.ok(lines[1].startsWith("[![my\\_repo.js]("));
  assert.deepEqual(
    imageUrls(markdown).map((url) => raw(url.searchParams.get("config"))),
    [
      [2, [["community/project", [1, 3], [101]]]],
      [2, [["another/my_repo.js", [2]]]],
    ],
  );
});

test("served overview and repository cards are identical to the previewed cards", async () => {
  const long = "아주 긴 제목 & <태그> \"따옴표\" 'x' ".repeat(6);
  const { data, document, selections } = setup(
    [
      pr(1),
      pr(2, { merged: false, status: "open" }),
      pr(3, { repository: "another/project", title: long }),
      pr(4, { merged: false, status: "closed" }),
    ],
    [issue(101), issue(102, { status: "closed" })],
    {
      heading: "나의 <기여> & 🚀",
      edits: {
        [pr(1).id]: {
          title: long.slice(0, 120),
          description: long.slice(0, 140),
        },
        [issue(101).id]: { description: "한글 설명 ]]> --> )" },
      },
    },
  );
  const [overview] = imageUrls(
    renderCardMarkdown(document, selections, site, "overview"),
  );
  const cards = imageUrls(
    renderCardMarkdown(document, selections, site, "linked"),
  );
  const expected = [
    renderReadmeSvg(document),
    ...getRepositoryCards(document).map((card) => card.svg),
  ];
  assert.equal(cards.length, 2);
  for (const [index, url] of [overview, ...cards].entries()) {
    const response = await respond(url.searchParams, data);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /^image\/svg\+xml/);
    assert.equal(
      response.headers.get("cache-control"),
      "public, max-age=300, s-maxage=300",
    );
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(
      response.headers.get("content-security-policy"),
      "default-src 'none'; sandbox",
    );
    const svg = await response.text();
    assert.equal(svg, expected[index]);
    assert.equal(svg.isWellFormed(), true);
    const $ = load(svg, { xml: true });
    assert.equal(
      $("script,image,foreignObject,a,[onload],[href],태그").length,
      0,
    );
    assert.match(svg, /prefers-color-scheme: dark/);
  }
  // The preview pins one color scheme; everything else is the served image.
  const withoutStyle = (svg) => svg.replace(/<style>.*?<\/style>/s, "");
  for (const scheme of ["light", "dark"])
    assert.equal(
      withoutStyle(renderReadmeSvg(document, scheme)),
      withoutStyle(expected[0]),
    );
});

test("titles left unchanged follow GitHub while edited titles stay fixed", async () => {
  const { document, selections } = setup([pr(1), pr(2)], [], {
    edits: { [pr(2).id]: { title: "직접 쓴 제목" } },
  });
  const [url] = imageUrls(
    renderCardMarkdown(document, selections, site, "overview"),
  );
  const renamed = portfolio(
    [
      pr(1, { title: "Renamed on GitHub", merged: false, status: "closed" }),
      pr(2, { title: "Also renamed" }),
    ],
    [],
  );
  const svg = await (await respond(url.searchParams, renamed)).text();
  assert.match(svg, /Renamed on GitHub/);
  assert.match(svg, /Closed PR/);
  assert.match(svg, /직접 쓴 제목/);
  assert.doesNotMatch(svg, /Also renamed/);
});

test("addresses too long for GitHub are refused with a way to shorten them", async () => {
  const prs = Array.from({ length: 6 }, (_, index) =>
    pr(index + 1, { repository: `owner/repo-${index % 3}` }),
  );
  const edits = Object.fromEntries(
    prs.map((item) => [
      item.id,
      { title: "한".repeat(120), description: "글".repeat(100) },
    ]),
  );
  const { data, document, selections } = setup(prs, [], { edits });
  assert.throws(
    () => renderCardMarkdown(document, selections, site, "overview"),
    /전체 이미지 주소가 [\d,]+자로 .*3,900자를 넘었어요.*저장소별 카드/,
  );
  const urls = imageUrls(
    renderCardMarkdown(document, selections, site, "linked"),
  );
  assert.equal(urls.length, 3);
  for (const url of urls) {
    assert.ok(url.href.length <= README_IMAGE_URL_LIMIT);
    assert.equal((await respond(url.searchParams, data)).status, 200);
  }
  const one = Array.from({ length: 6 }, (_, index) => pr(index + 1));
  const single = setup(one, [], {
    edits: Object.fromEntries(
      one.map((item) => [item.id, Object.values(edits)[0]]),
    ),
  });
  assert.throws(
    () =>
      renderCardMarkdown(single.document, single.selections, site, "linked"),
    /project 카드 주소가 .*제목과 설명을 줄여주세요/,
  );
});

test("Markdown is not produced without a public HTTPS site address", () => {
  const { document, selections } = setup([pr(1)]);
  for (const address of ["", "http://localhost:3000", "https://127.0.0.1"])
    assert.throws(
      () => renderCardMarkdown(document, selections, address, "overview"),
      /공개 HTTPS 배포 주소/,
    );
});

test("invalid targets and configurations are rejected before contacting GitHub", async () => {
  const lookup = mock.fn();
  const good = payload([2, [["community/project", [1]]]]);
  const target = { repository: "community/project" };
  const cases = [
    query("overview", good, target),
    query("overview", good, { entry: pr(1).id }),
    query("grouped", good),
    query("grouped", good, { repository: "elsewhere/project" }),
    query("grouped", good, { repository: "../../etc" }),
    query("grouped", good, { ...target, entry: pr(1).id }),
    query("overview", good, { token: "secret" }),
    ...[
      [2],
      [3, [["community/project", [1]]]],
      [2, "community/project"],
      [2, []],
      [2, [["community/project"]]],
      [2, [["community/project", []]]],
      [2, [["community/project", [], [101]]]],
      [2, [["community/project", ["1"]]]],
      [2, [["community/project", [0]]]],
      [2, [["community/project", [1.5]]]],
      [2, [["community/project", [1, 1]]]],
      [2, [["community/project", [[]]]]],
      [2, [["community/project", [[1, 2]]]]],
      [2, [["community/project", [[1, "a", "b", "c"]]]]],
      [2, [["community/project", [[1, "a".repeat(121)]]]]],
      [2, [["community/project", [1, 2, 3, 4, 5, 6, 7]]]],
      [2, [["community/project#1", [1]]]],
      [2, [["kiimyjun/own", [1]]]],
      [2, [["community/project", [1]]], { heading: 1 }],
      [2, [["community/project", [1]]], "H", "extra"],
    ].map((value) => query("overview", payload(value))),
    query("overview", "%%%"),
    query("overview", "a".repeat(6001)),
  ];
  for (const params of cases) {
    const response = await respond(params, lookup);
    assert.equal(response.status, 400, params.toString());
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).error.code, "INVALID_QUERY");
  }
  assert.equal(lookup.mock.callCount(), 0);
});

test("the issue history is requested only for cards that show an issue", async () => {
  const other = { repository: "another/project" };
  const { data, selections } = setup([pr(1), pr(2, other)], [issue(101)]);
  const config = encodeReadmeConfig({ heading: "", selections });
  const lookup = mock.fn(async () => data);
  await respond(query("overview", config), lookup);
  await respond(
    query("grouped", config, { repository: "another/project" }),
    lookup,
  );
  assert.deepEqual(
    lookup.mock.calls.map((call) => call.arguments),
    [
      ["kiimyjun", { issues: true }],
      ["kiimyjun", { issues: false }],
    ],
  );
});

test("items that are gone or private are left out without hiding the rest of the card", async () => {
  const other = { repository: "secret-org/secret-repo" };
  const { selections } = setup(
    [pr(1), pr(9, other)],
    [issue(101), issue(102), issue(9, other)],
  );
  const config = encodeReadmeConfig({
    heading: "",
    selections: selections.map((item) => ({ ...item, title: "" })),
  });
  const getRepository = mock.fn(async () => ({
    data: { private: true, full_name: "secret-org/secret-repo" },
  }));
  const getPull = mock.fn();
  const issueLookup = mock.fn(missingIssue);
  const response = await respond(
    query("overview", config),
    portfolio([pr(1)], [issue(101)]),
    {
      issueLookup,
      prLookup: (username, repository, number) =>
        loadPublicPullRequest(
          username,
          repository,
          number,
          getRepository,
          getPull,
        ),
    },
  );
  assert.equal(response.status, 200);
  const svg = await response.text();
  assert.match(svg, /1 PR · 1 merged · 1 related issue|Projects: 1\. PRs: 1/);
  assert.doesNotMatch(svg, /secret/);
  assert.equal(getPull.mock.callCount(), 0);
  // Issues next to an unconfirmed PR are never looked up.
  assert.deepEqual(
    issueLookup.mock.calls.map((call) => call.arguments),
    [["community/project", 102]],
  );
  const none = await respond(query("overview", config), portfolio([], []));
  assert.equal(none.status, 404);
  assert.equal((await none.json()).error.code, "CONTRIBUTION_NOT_FOUND");
});

test("another author's PR is refused while their public issue can accompany a selected PR", async () => {
  const project = {
    private: false,
    visibility: "public",
    full_name: "community/project",
  };
  const item = {
    number: 5,
    title: "Reported by someone else",
    state: "open",
    user: { login: "someone-else" },
    base: { repo: project },
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    merged_at: null,
  };
  const getRepository = async () => ({ data: project });
  const get = async () => ({ data: item });
  const lookups = {
    prLookup: (username, repository, number) =>
      loadPublicPullRequest(username, repository, number, getRepository, get),
    issueLookup: (repository, number) =>
      loadPublicIssue(repository, number, getRepository, get),
  };
  const target = { repository: "community/project" };
  const refused = await respond(
    query("grouped", payload([2, [["community/project", [5]]]]), target),
    portfolio([], []),
    lookups,
  );
  assert.equal(refused.status, 404);
  const accepted = await respond(
    query("grouped", payload([2, [["community/project", [1], [5]]]]), target),
    portfolio([pr(1)], []),
    lookups,
  );
  assert.equal(accepted.status, 200);
  assert.match(await accepted.text(), /Reported by someone else/);
});

test("GitHub failures return uncached errors rather than incomplete cards", async () => {
  const config = payload([2, [["community/project", [1, 2]]]]);
  for (const [code, status] of [
    ["GITHUB_RATE_LIMITED", 429],
    ["GITHUB_UNAVAILABLE", 502],
    ["SERVICE_UNAVAILABLE", 503],
  ])
    for (const [source, lookups] of [
      [missing(code), {}],
      [portfolio([pr(1)], []), { prLookup: missing(code) }],
    ]) {
      const response = await respond(
        query("overview", config),
        source,
        lookups,
      );
      assert.equal(response.status, status);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
});

test("credentials never reach the address, image, error response or logs", async (t) => {
  const secret = "ghp_testonlysentinelvalue";
  const previous = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = secret;
  t.after(() => {
    if (previous === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = previous;
  });
  const logs = ["log", "warn", "error", "info", "debug"].map((method) =>
    t.mock.method(console, method, () => {}),
  );
  const { data, document, selections } = setup([pr(1)]);
  const markdown = renderCardMarkdown(document, selections, site, "overview");
  const [url] = imageUrls(markdown);
  const image = await respond(url.searchParams, data);
  const failure = await respond(url.searchParams, async () => {
    throw new Error(`Authorization: Bearer ${secret}`);
  });
  assert.equal(failure.status, 500);
  for (const text of [
    markdown,
    await image.text(),
    JSON.stringify([...image.headers]),
    await failure.text(),
    JSON.stringify([...failure.headers]),
  ])
    assert.doesNotMatch(text, /ghp_|Bearer|Authorization/);
  for (const log of logs) assert.equal(log.mock.callCount(), 0);
});
