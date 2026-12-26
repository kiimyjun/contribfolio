import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { load } from "cheerio";
import { generateCards } from "../action/generate.mjs";
import {
  encodeReadmeConfig,
  decodeReadmeConfig,
} from "../src/lib/github/readme-config.ts";
import {
  ACTION_CONFIG_LIMIT,
  repositoryCardPath,
  renderActionReadme,
  renderActionWorkflow,
} from "../src/lib/github/readme-action.ts";
import {
  getRepositoryCards,
  renderReadmeSvg,
} from "../src/lib/github/readme-renderer.ts";
import { selectionFor } from "../src/lib/github/portfolio.ts";
import { pr, issue, portfolio, document } from "./portfolio-fixtures.mjs";

function configuration(items = [pr(1)]) {
  return encodeReadmeConfig(
    {
      heading: "Open Source Contributions",
      selections: items.map(selectionFor),
    },
    ACTION_CONFIG_LIMIT,
  );
}
function responses(items) {
  const result = {};
  for (const item of items) {
    const repository = {
      full_name: item.repository,
      private: false,
      visibility: "public",
    };
    result[`https://api.github.com/repos/${item.repository.toLowerCase()}`] =
      repository;
    result[
      `https://api.github.com/repos/${item.repository.toLowerCase()}/${item.kind === "pr" ? "pulls" : "issues"}/${item.number}`
    ] = {
      number: item.number,
      title: item.title,
      state: item.status === "open" ? "open" : "closed",
      user: { login: "kiimyjun" },
      base: { repo: repository },
      created_at: item.createdAt,
      updated_at: item.updatedAt,
      merged_at: item.mergedAt,
    };
  }
  return result;
}
function requester(values, calls = []) {
  return async (url, options) => {
    calls.push(url);
    assert.equal(options.headers.Authorization, "Bearer workflow-token");
    return Response.json(values[url] ?? {}, {
      status: url in values ? 200 : 404,
    });
  };
}
async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), "contribfolio-action-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("workflow uses an automatic token, schedule, pinned version and commits only generated images", () => {
  const data = document();
  data.entries[0].title = "${{ secrets.DO_NOT_INTERPOLATE }} $(touch unsafe)";
  const ref = "a".repeat(40);
  const yaml = renderActionWorkflow(data, ref);
  assert.match(yaml, new RegExp(`uses: kiimyjun/contribfolio@${ref}`));
  assert.match(yaml, /github-token: \$\{\{ secrets.GITHUB_TOKEN \}\}/);
  assert.match(yaml, /contents: write/);
  assert.match(yaml, /workflow_dispatch:/);
  assert.match(yaml, /cron: "17 18 \* \* \*"/);
  assert.match(yaml, /git add -- profile-contribfolio/);
  assert.doesNotMatch(
    yaml,
    /git add -A|git add \.|--force|contribfolio\.vercel|DO_NOT_INTERPOLATE|touch unsafe/,
  );
  const token = /config: ([A-Za-z\d_-]+)/.exec(yaml)[1];
  assert.equal(
    decodeReadmeConfig(token, ACTION_CONFIG_LIMIT).selections[0].title,
    data.entries[0].title,
  );
  assert.match(
    renderActionWorkflow(data, "bad\nrun: malicious"),
    /@actions-v1/,
  );
});

test("linked README contains only the heading and one linked card per repository", () => {
  const items = [pr(1), pr(2, { repository: "another/project" }), issue(101)];
  const value = document(
    portfolio(
      items.filter((x) => x.kind === "pr"),
      [items[2]],
    ),
    items,
  );
  const $ = load(renderActionReadme(value));
  const cards = getRepositoryCards(value);
  assert.equal(cards.length, 2);
  assert.equal($("img").length, cards.length);
  $("img").each((index, element) => {
    assert.equal(
      $(element).attr("src"),
      `./profile-contribfolio/${repositoryCardPath(cards[index].repository)}`,
    );
    assert.equal($(element).parent("a").attr("href"), cards[index].targetUrl);
  });
  assert.equal(
    cards[0].targetUrl,
    "https://github.com/community/project/pulls?q=is%3Apr%20author%3Akiimyjun",
  );
  assert.equal(
    repositoryCardPath("Community/Project"),
    "community/project/card.svg",
  );
  assert.notEqual(
    repositoryCardPath(cards[0].repository),
    repositoryCardPath(cards[1].repository),
  );
  assert.throws(() => repositoryCardPath("../escape"));
  assert.equal(
    $.root().text().replace(/\s+/g, " ").trim(),
    "## Open Source Contributions",
  );
  assert.doesNotMatch(
    renderActionReadme(value),
    /api\/github|config=|data:image|GITHUB_TOKEN/,
  );
  assert.equal(
    renderActionReadme(value, "overview"),
    "![Open Source Contributions](./profile-contribfolio/contributions.svg)\n",
  );
});

test("overview image shows only the heading, totals and cards", () => {
  const $ = load(renderReadmeSvg(document()), { xml: true });
  assert.deepEqual(
    $("svg > g")
      .first()
      .children("text")
      .map((_, element) => $(element).text())
      .get(),
    ["Open Source Contributions", "1", "Project", "3", "PRs", "3", "Merged"],
  );
});

test("action config accepts full selections beyond the legacy hosted URL limit", () => {
  const prs = Array.from({ length: 6 }, (_, i) => pr(i + 1));
  const issues = Array.from({ length: 6 }, (_, i) => issue(i + 101));
  const value = document(portfolio(prs, issues), [...prs, ...issues]);
  for (const item of value.entries) {
    item.title = "한".repeat(120);
    item.description = "글".repeat(140);
  }
  const yaml = renderActionWorkflow(value);
  const token = /config: ([A-Za-z\d_-]+)/.exec(yaml)[1];
  assert.ok(token.length > 6000);
  assert.equal(
    decodeReadmeConfig(token, ACTION_CONFIG_LIMIT).selections.length,
    12,
  );
});

test("generator writes standalone SVGs matching every relative README image, with no service request", async (t) => {
  const root = await workspace(t);
  const items = [
    pr(1),
    pr(2, { status: "closed", merged: false, mergedAt: null }),
    issue(101),
  ];
  const calls = [];
  const files = await generateCards({
    username: "KiimyJun",
    config: configuration(items),
    token: "workflow-token",
    workspace: root,
    request: requester(responses(items), calls),
  });
  assert.deepEqual(files, [
    "profile-contribfolio/contributions.svg",
    "profile-contribfolio/community/project/card.svg",
  ]);
  assert.equal(
    calls.filter((x) => x === "https://api.github.com/repos/community/project")
      .length,
    1,
  );
  const value = document(portfolio(items.slice(0, 2), [items[2]]), items);
  const $ = load(renderActionReadme(value));
  for (const element of $("img").toArray()) {
    const relative = $(element).attr("src").slice(2);
    assert.ok(files.includes(relative));
    const svg = load(await readFile(join(root, relative), "utf8"), {
      xml: true,
    });
    assert.equal(svg("svg").length, 1);
    assert.equal(svg("script,image,foreignObject,a").length, 0);
  }
  const card = load(
    await readFile(
      join(root, "profile-contribfolio/community/project/card.svg"),
      "utf8",
    ),
    { xml: true },
  );
  assert.equal(card('g[data-octicon="git-merge"]').attr("fill"), "#8250df");
  assert.equal(card('g[data-status="Closed PR"]').attr("fill"), "#59636e");
  assert.equal(card('g[data-status="Open issue"]').attr("fill"), "#1a7f37");
  assert.ok(calls.every((x) => x.startsWith("https://api.github.com/repos/")));
});

test("private sources fail before contribution lookup or replacing previous generated images", async (t) => {
  const root = await workspace(t);
  await mkdir(join(root, "profile-contribfolio"));
  await writeFile(
    join(root, "profile-contribfolio/contributions.svg"),
    "previous-image",
  );
  const values = responses([pr(1)]);
  values["https://api.github.com/repos/community/project"].private = true;
  const calls = [];
  await assert.rejects(
    () =>
      generateCards({
        username: "kiimyjun",
        config: configuration(),
        token: "workflow-token",
        workspace: root,
        request: requester(values, calls),
      }),
    /public repositories/,
  );
  assert.deepEqual(calls, ["https://api.github.com/repos/community/project"]);
  assert.equal(
    await readFile(
      join(root, "profile-contribfolio/contributions.svg"),
      "utf8",
    ),
    "previous-image",
  );
});

test("invalid config, credentials, authors and output traversal cannot publish images", async (t) => {
  const root = await workspace(t);
  const base = {
    username: "kiimyjun",
    config: configuration(),
    token: "workflow-token",
    workspace: root,
  };
  for (const change of [
    { username: "../bad" },
    { config: "invalid" },
    { token: "" },
    { outputDirectory: "../outside" },
    { outputDirectory: "/tmp/outside" },
    { outputDirectory: ".git" },
  ]) {
    let calls = 0;
    await assert.rejects(() =>
      generateCards({
        ...base,
        ...change,
        request: async () => {
          calls++;
          throw new Error("unexpected upstream request");
        },
      }),
    );
    assert.equal(calls, 0);
  }
  const values = responses([pr(1)]);
  values["https://api.github.com/repos/community/project/pulls/1"].user.login =
    "another-user";
  await assert.rejects(
    () => generateCards({ ...base, request: requester(values) }),
    /authored by/,
  );
  assert.deepEqual(await readdir(root), []);
});

test("output directories cannot follow repository symlinks outside the workspace", async (t) => {
  const root = await workspace(t);
  const outside = await workspace(t);
  await symlink(outside, join(root, "profile-contribfolio"));
  await assert.rejects(
    () =>
      generateCards({
        username: "kiimyjun",
        config: configuration(),
        token: "workflow-token",
        workspace: root,
        request: requester(responses([pr(1)])),
      }),
    /symbolic links/,
  );
  assert.deepEqual(await readdir(outside), []);
});

test("the exact action entry runs without installed packages and produces GitHub output metadata", async (t) => {
  const root = await workspace(t);
  const mock = join(root, "mock-fetch.mjs");
  const output = join(root, "github-output.txt");
  await writeFile(
    mock,
    `import { registerHooks } from "node:module";\nregisterHooks({load(url, context, nextLoad) { if (url.includes("/node_modules/")) throw new Error("Unexpected package dependency"); return nextLoad(url, context); }});\nconst values = ${JSON.stringify(responses([pr(1)]))};\nglobalThis.fetch = async (url) => Response.json(values[url] ?? {}, { status: url in values ? 200 : 404 });\n`,
  );
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      mock,
      fileURLToPath(new URL("../action/index.mjs", import.meta.url)),
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        GITHUB_WORKSPACE: root,
        GITHUB_OUTPUT: output,
        GITHUB_STEP_SUMMARY: join(root, "summary.txt"),
        CONTRIBFOLIO_USERNAME: "kiimyjun",
        CONTRIBFOLIO_CONFIG: configuration(),
        CONTRIBFOLIO_OUTPUT_DIRECTORY: "profile-contribfolio",
        GITHUB_TOKEN: "workflow-token",
      },
    },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Generated 2 SVG files/);
  assert.match(
    await readFile(output, "utf8"),
    /files=\["profile-contribfolio\/contributions.svg"/,
  );
});
