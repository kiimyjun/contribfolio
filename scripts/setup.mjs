import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const status = spawnSync("git", ["status", "--porcelain"], { encoding: "utf8" });
if (status.status !== 0 || status.stdout.trim()) {
  throw new Error("먼저 작업 내용을 커밋한 뒤 npm run setup을 실행하세요.");
}

run("npm", ["install"]);
run("git", ["add", "--", "package-lock.json"]);

const changed = spawnSync("git", ["diff", "--cached", "--quiet", "--", "package-lock.json"]);
if (changed.status === 1) {
  run("git", ["commit", "--only", "-m", "chore: lock project dependencies", "--", "package-lock.json"]);
} else if (changed.status !== 0) {
  process.exit(changed.status ?? 1);
}

run("node", ["scripts/connect-github.mjs"]);
