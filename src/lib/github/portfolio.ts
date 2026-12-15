import type { ApiFailureResponse } from "@/lib/github/api-error";
import type {
  ContributionCategory,
  ContributionItem,
} from "@/lib/github/contributions";
import { normalizeGitHubUsername } from "@/lib/github/username";

export const PORTFOLIO_SELECTION_LIMIT = 6;
export const PORTFOLIO_TITLE_LIMIT = 120;
export const PORTFOLIO_DESCRIPTION_LIMIT = 140;

export type PortfolioData = { username: string; prs: ContributionCategory };
export type PortfolioApiResponse =
  { portfolio: PortfolioData } | ApiFailureResponse;
export type PortfolioSelection = {
  id: string;
  title: string;
  description: string;
};
export type ReadmeEntry = {
  repository: string;
  number: number;
  url: string;
  title: string;
  description: string;
  status: ContributionItem["status"];
  merged: boolean | null;
  createdAt: string;
};
export type ReadmeDocument = {
  username: string;
  heading: string;
  fetchedAt: string;
  partial: boolean;
  entries: ReadmeEntry[];
};

function singleLine(value: string, limit: number) {
  const normalized = Array.from(value)
    .map((char) => {
      const point = char.codePointAt(0)!;
      return point >= 32 && !(point >= 127 && point <= 159) ? char : " ";
    })
    .join("")
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(normalized).slice(0, limit).join("");
}

export function createReadmeDocument(
  data: PortfolioData,
  selections: PortfolioSelection[],
  heading: string,
): ReadmeDocument {
  const username = normalizeGitHubUsername(data.username);
  if (
    !username ||
    !data.prs.coverage.fetchedAt ||
    !Number.isFinite(Date.parse(data.prs.coverage.fetchedAt)) ||
    data.prs.coverage.status === "unavailable"
  )
    throw new Error("Portfolio source unavailable");
  if (
    selections.length === 0 ||
    selections.length > PORTFOLIO_SELECTION_LIMIT ||
    new Set(selections.map((entry) => entry.id)).size !== selections.length
  )
    throw new Error("Invalid selection");
  const entries = selections.map((selection) => {
    const item = data.prs.items.find(
      (item) => item.id === selection.id && item.kind === "pr",
    );
    if (
      !item ||
      !/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(item.repository) ||
      !Number.isSafeInteger(item.number) ||
      item.number < 1
    )
      throw new Error("Invalid pull request");
    return {
      repository: item.repository,
      number: item.number,
      url: `https://github.com/${item.repository}/pull/${item.number}`,
      title:
        singleLine(selection.title, PORTFOLIO_TITLE_LIMIT) ||
        singleLine(item.title, PORTFOLIO_TITLE_LIMIT),
      description: singleLine(
        selection.description,
        PORTFOLIO_DESCRIPTION_LIMIT,
      ),
      status: item.status,
      merged: item.merged,
      createdAt: item.createdAt,
    };
  });
  return {
    username,
    heading: singleLine(heading, 48) || "Open Source Contributions",
    fetchedAt: data.prs.coverage.fetchedAt,
    partial: data.prs.coverage.status === "partial",
    entries,
  };
}

export function getDefaultSelections(
  data: PortfolioData,
): PortfolioSelection[] {
  const merged = data.prs.items.filter(
    (item) => item.kind === "pr" && item.merged === true,
  );
  return (
    merged.length ? merged : data.prs.items.filter((item) => item.kind === "pr")
  )
    .slice(0, 3)
    .map((item) => ({
      id: item.id,
      title: singleLine(item.title, PORTFOLIO_TITLE_LIMIT),
      description: "",
    }));
}

export function readmeFilename(username: string) {
  const normalized = normalizeGitHubUsername(username);
  if (!normalized) throw new Error("Invalid username");
  return `contribfolio-${normalized}.svg`;
}

function xml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[char]!,
  );
}

function lines(value: string, units: number, maximum = 1) {
  const output: string[] = [];
  let current = "";
  let width = 0;
  const characters = Array.from(value);
  for (let index = 0; index < characters.length; index++) {
    const character = characters[index];
    const size =
      character.codePointAt(0)! > 255 || /[MW@%]/.test(character)
        ? 2
        : /[A-Z]/.test(character)
          ? 1.5
          : 1;
    if (width + size > units) {
      if (output.length === maximum - 1) {
        output.push(current.trimEnd() + "…");
        return output;
      }
      output.push(current.trimEnd());
      current = "";
      width = 0;
    }
    current += character;
    width += size;
  }
  if (current) output.push(current.trim());
  return output;
}

export function renderReadmeSvg(document: ReadmeDocument) {
  const width = 880;
  const height = 252 + document.entries.length * 178 + 58;
  const text = (
    x: number,
    y: number,
    value: string,
    size = 14,
    color = "#eef3f7",
    weight = 400,
  ) =>
    `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}">${xml(value)}</text>`;
  const projects = new Set(
    document.entries.map((item) => item.repository.toLowerCase()),
  ).size;
  const merged = document.entries.some((item) => item.merged === null)
    ? "—"
    : String(document.entries.filter((item) => item.merged).length);
  const cards = document.entries
    .map((item, index) => {
      const y = 252 + index * 178;
      const status =
        item.merged === null
          ? "Merge unknown"
          : item.status === "merged"
            ? "Merged"
            : item.status === "open"
              ? "Open"
              : "Closed";
      const statusColor = item.status === "merged" ? "#81e5b3" : "#a7b5c5";
      return `<g><rect x="28" y="${y}" width="824" height="164" rx="12" fill="#111b26" stroke="#2c3e50"/>
      ${text(48, y + 28, lines(item.repository, 66)[0], 14, "#81e5b3", 600)}
      <rect x="702" y="${y + 12}" width="130" height="26" rx="7" fill="#1b2a39"/>
      ${text(714, y + 30, status, 12, statusColor, 600)}
      ${lines(item.title, 74, 2)
        .map((line, i) => text(48, y + 61 + i * 23, line, 18, "#eef3f7", 600))
        .join("")}
      ${lines(item.description, 96, 2)
        .map((line, i) => text(48, y + 107 + i * 18, line, 13, "#a7b5c5"))
        .join("")}
      ${text(48, y + 146, `PR #${item.number}`, 12, "#81e5b3")}
      ${text(630, y + 146, `Created ${item.createdAt.slice(0, 10)}`, 12, "#a7b5c5")}</g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="portfolio-title portfolio-description">
    <title id="portfolio-title">${xml(document.heading)} · @${xml(document.username)}</title>
    <desc id="portfolio-description">Selected public pull requests. Projects: ${projects}. PRs: ${document.entries.length}. Merged PRs: ${merged}. Source snapshot: ${xml(document.fetchedAt)}.</desc>
    <rect x="0.5" y="0.5" width="879" height="${height - 1}" rx="16" fill="#0a1017" stroke="#2c3e50"/>
    <g font-family="Arial, Apple SD Gothic Neo, Malgun Gothic, sans-serif">
      ${text(28, 36, "contribfolio", 15, "#81e5b3", 700)}
      ${text(28, 78, lines(document.heading, 50)[0], 28, "#eef3f7", 700)}
      ${text(28, 104, `@${document.username} · Public contribution portfolio`, 14, "#a7b5c5")}
      <rect x="28" y="126" width="824" height="78" rx="12" fill="#1b2a39"/>
      ${[
        ["Projects", String(projects)],
        ["PRs", String(document.entries.length)],
        ["Merged PRs", merged],
      ]
        .map(
          ([label, value], index) =>
            text(48 + index * 274, 160, value, 26, "#eef3f7", 700) +
            text(48 + index * 274, 185, label, 13, "#a7b5c5"),
        )
        .join("")}
      ${text(28, 232, `Selected PRs only · Source: latest up to 200 public PRs${document.partial ? " · Partial collection" : ""}`, 12, "#a7b5c5")}
      ${cards}
      ${text(28, height - 32, `Source snapshot: ${document.fetchedAt.slice(0, 10)} · Static export`, 12, "#a7b5c5")}
      ${text(742, height - 32, "contribfolio", 13, "#81e5b3", 600)}
    </g></svg>`;
}

function markdown(value: string) {
  return xml(value).replace(/[\\`*_[\]{}()!|#~]/g, "\\$&");
}

export function renderReadmeMarkdown(document: ReadmeDocument) {
  return [
    `## ${markdown(document.heading)}`,
    "",
    `![${markdown(document.heading)} by @${document.username}](./assets/${readmeFilename(document.username)})`,
    "",
    "<details>",
    "<summary>Selected pull requests</summary>",
    "",
    ...document.entries.flatMap((item) => [
      `- **[${markdown(item.repository)} #${item.number} · ${markdown(item.title)}](${item.url})** · ${item.merged === null ? "Merge unknown" : item.status === "merged" ? "Merged" : item.status === "open" ? "Open" : "Closed"}`,
      ...(item.description ? [`  ${markdown(item.description)}`] : []),
    ]),
    "",
    "</details>",
    "",
    `<sub>Selected public PRs only · Source snapshot: ${document.fetchedAt.slice(0, 10)} · Static export${document.partial ? " · Partial source collection" : ""}</sub>`,
    "",
  ].join("\n");
}
