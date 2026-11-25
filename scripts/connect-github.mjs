import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));

function capture(command, args) {
  return spawnSync(command, args, { encoding: "utf8" });
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function output(command, args) {
  const result = capture(command, args);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || `${command} 실행 실패`);
  return result.stdout.trim();
}

if (!existsSync("package-lock.json")) {
  throw new Error("먼저 npm run setup으로 의존성을 설치하고 검증하세요.");
}

if (output("git", ["status", "--porcelain"])) {
  throw new Error("먼저 작업 내용을 커밋하세요. 커밋하지 않은 파일은 자동으로 올리지 않습니다.");
}

const branch = output("git", ["branch", "--show-current"]);
if (branch !== "chore/initial-setup") {
  throw new Error("초기 연결은 chore/initial-setup 브랜치에서 실행하세요.");
}

run("npm", ["run", "check"]);
if (output("git", ["status", "--porcelain"])) {
  throw new Error("검사 과정에서 파일이 변경되었습니다. 변경 내용을 확인하고 커밋한 뒤 다시 실행하세요.");
}
run("gh", ["--version"]);

if (capture("gh", ["auth", "status", "--hostname", "github.com"]).status !== 0) {
  run("gh", [
    "auth", "login", "--hostname", "github.com", "--git-protocol", "https",
    "--scopes", "repo,workflow", "--web",
  ]);
}

const owner = output("gh", ["api", "user", "--jq", ".login"]);
const repository = `${owner}/contribfolio`;
const expectedOrigins = [
  `https://github.com/${repository}.git`,
  `https://github.com/${repository}`,
  `git@github.com:${repository}.git`,
];
const origin = capture("git", ["remote", "get-url", "origin"]);
if (origin.status === 0 && !expectedOrigins.includes(origin.stdout.trim())) {
  throw new Error("origin이 현재 계정의 contribfolio 저장소와 다릅니다. 기존 연결을 확인하세요.");
}

const existing = capture("gh", ["api", `repos/${repository}`]);
if (existing.status !== 0) {
  let failure;
  try {
    failure = JSON.parse(existing.stdout);
  } catch {
    throw new Error(existing.stderr.trim() || "GitHub 저장소 조회 실패");
  }

  if (String(failure.status) !== "404") {
    throw new Error(existing.stderr.trim() || "GitHub 저장소 조회 실패");
  }

  run("gh", [
    "repo", "create", repository, "--private", "--description",
    "GitHub achievements estimates and open-source contribution portfolios",
  ]);
}

const remote = JSON.parse(output("gh", [
  "repo", "view", repository, "--json", "isPrivate,url",
]));
if (!remote.isPrivate) {
  throw new Error("대상 저장소가 Private이 아니어서 업로드를 중단했습니다.");
}

if (origin.status !== 0) {
  run("git", ["remote", "add", "origin", `https://github.com/${repository}.git`]);
}

run("git", ["push", "--set-upstream", "origin", "main"]);
run("git", ["push", "--set-upstream", "origin", branch]);

const pullRequests = JSON.parse(output("gh", [
  "pr", "list", "--repo", repository, "--base", "main", "--head", branch,
  "--state", "open", "--json", "url",
]));

if (pullRequests.length) {
  console.log(pullRequests[0].url);
} else {
  run("gh", [
    "pr", "create", "--repo", repository, "--base", "main", "--head", branch,
    "--draft", "--title", "chore: bootstrap contribfolio development environment",
    "--body-file", "docs/INITIAL_PR.md",
  ]);
}

console.log(`Private 저장소 연결 완료: ${remote.url}`);
