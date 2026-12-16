import {
  lstat,
  mkdir,
  realpath,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createReadmeDocument } from "../src/lib/github/portfolio.ts";
import {
  ACTION_CONFIG_LIMIT,
  repositoryCardPath,
} from "../src/lib/github/readme-action.ts";
import { decodeReadmeConfig } from "../src/lib/github/readme-config.ts";
import {
  getRepositoryCards,
  renderReadmeSvg,
} from "../src/lib/github/readme-renderer.ts";
import { normalizeGitHubUsername } from "../src/lib/github/username.ts";
import { loadSelectedContributions } from "./github.mjs";

async function directory(root, relative) {
  let current = root;
  for (const segment of relative.split("/")) {
    current = join(current, segment);
    let info;
    try {
      info = await lstat(current);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (info?.isSymbolicLink() || (info && !info.isDirectory()))
      throw new Error(
        "Generated card directories must not be symbolic links or files.",
      );
    if (!info) await mkdir(current);
  }
  return current;
}

function safeDirectory(value) {
  return (
    typeof value === "string" &&
    value.length <= 160 &&
    value.split("/").every((part) => /^[a-z\d][a-z\d_.-]*$/i.test(part))
  );
}

export async function generateCards({
  username: input,
  config: tokenConfig,
  token,
  workspace,
  outputDirectory = "profile-contribfolio",
  request = fetch,
}) {
  const username = normalizeGitHubUsername(
    typeof input === "string" ? input : "",
  );
  if (!username) throw new Error("A valid GitHub username is required.");
  if (!safeDirectory(outputDirectory))
    throw new Error(
      "The output directory must be a relative directory inside the checked-out repository.",
    );
  let config;
  try {
    config = decodeReadmeConfig(tokenConfig ?? "", ACTION_CONFIG_LIMIT);
  } catch {
    throw new Error(
      "Invalid contribfolio configuration. Copy the workflow again from the editor.",
    );
  }
  const data = await loadSelectedContributions(
    username,
    config.selections,
    token,
    request,
  );
  const document = createReadmeDocument(
    data,
    config.selections,
    config.heading,
  );
  const artifacts = [
    { path: "contributions.svg", svg: renderReadmeSvg(document) },
    ...getRepositoryCards(document).map((card) => ({
      path: repositoryCardPath(card.repository),
      svg: card.svg,
    })),
  ];
  const root = await realpath(workspace);
  const output = await directory(root, outputDirectory);
  for (const artifact of artifacts) {
    const segments = artifact.path.split("/");
    const filename = segments.pop();
    const parent = segments.length
      ? await directory(output, segments.join("/"))
      : output;
    const temporary = join(parent, `.contribfolio-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, artifact.svg, {
        encoding: "utf8",
        flag: "wx",
      });
      await rename(temporary, join(parent, filename));
    } finally {
      await unlink(temporary).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
    }
  }
  return artifacts.map((artifact) => `${outputDirectory}/${artifact.path}`);
}
