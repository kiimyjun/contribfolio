import { publicSiteOrigin } from "@/lib/github/readme-config";
import {
  readmeFilename,
  repositoryName,
  type ReadmeDocument,
  type ReadmeEntry,
  type ReadmeGroup,
} from "@/lib/github/portfolio";

export type CardFragment = {
  key: string;
  part: "repository" | "entry";
  repository: string;
  entry?: string;
  targetUrl: string;
  alt: string;
  svg: string;
  height: number;
};
export const README_CARD_WIDTH = 880;
const ink = "#171717";
const muted = "#737373";
const purple = "#8250df";

export function escapeXml(value: string) {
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
function text(
  x: number,
  y: number,
  value: string,
  size = 14,
  color = ink,
  weight = 400,
) {
  return `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}">${escapeXml(value)}</text>`;
}
function characterUnits(character: string) {
  return character.codePointAt(0)! > 255 || /[MW@%mw]/.test(character)
    ? 2
    : /[A-Z]/.test(character)
      ? 1.5
      : 1;
}
function lines(value: string, units: number, maximum = 1) {
  const result: string[] = [];
  let current = "";
  let width = 0;
  for (const character of Array.from(value)) {
    const size = characterUnits(character);
    if (width + size > units) {
      const space = current.lastIndexOf(" ");
      const wrapAtSpace = space > current.length / 2;
      const line = wrapAtSpace ? current.slice(0, space) : current;
      if (result.length === maximum - 1) {
        result.push(line.trimEnd() + "…");
        return result;
      }
      result.push(line.trimEnd());
      current = wrapAtSpace ? current.slice(space + 1) : "";
      width = Array.from(current).reduce(
        (sum, char) => sum + characterUnits(char),
        0,
      );
    }
    if (!current && character === " ") continue;
    current += character;
    width += size;
  }
  if (current) result.push(current.trim());
  return result;
}

export function contributionStatus(
  entry: Pick<ReadmeEntry, "kind" | "merged" | "status">,
) {
  return entry.kind === "issue"
    ? entry.status === "open"
      ? "Open issue"
      : "Closed issue"
    : entry.merged === null
      ? "Merge unknown"
      : entry.merged === true
        ? "Merged"
        : entry.status === "open"
          ? "Open PR"
          : "Closed PR";
}

function icon(entry: ReadmeEntry, x: number, y: number) {
  const shape =
    entry.kind === "issue"
      ? entry.status === "closed"
        ? '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'
        : '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="1"/>'
      : entry.merged === true
        ? '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>'
        : entry.status === "closed"
          ? '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M6 9v6m8-12 7 7m0-7-7 7"/>'
          : '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M6 9v12m9-18-3 3 3 3m-3-3h4a2 2 0 0 1 2 2v7"/>';
  return `<g transform="translate(${x} ${y})" fill="none" stroke="${entry.kind === "pr" && entry.merged === true ? purple : muted}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" data-status="${contributionStatus(entry)}">${shape}</g>`;
}

function frame(height: number, body: string, title: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="${height}" viewBox="0 0 880 ${height}" role="img"><title>${escapeXml(title)}</title><rect x="0.5" y="0.5" width="879" height="${height - 1}" rx="12" fill="#ffffff" stroke="#e5e5e5"/><g font-family="Arial, Apple SD Gothic Neo, Malgun Gothic, sans-serif">${body}</g></svg>`;
}

function repositoryCard(group: ReadmeGroup) {
  const unknown = group.prs.some((item) => item.merged === null);
  const merged = unknown
    ? "—"
    : String(group.prs.filter((item) => item.merged).length);
  const body =
    text(28, 28, "REPOSITORY", 11, muted, 600) +
    text(28, 60, lines(group.name, 54)[0], 24, ink, 700) +
    text(
      28,
      87,
      `${group.prs.length} ${group.prs.length === 1 ? "PR" : "PRs"}  /  ${merged} merged  /  ${group.issues.length} related ${group.issues.length === 1 ? "issue" : "issues"}`,
      13,
      muted,
    ) +
    text(820, 61, "↗", 22, muted);
  return { svg: frame(110, body, group.name), height: 110 };
}

function entryCard(entry: ReadmeEntry) {
  const title = lines(entry.title, 72, 2);
  const description = lines(entry.description, 96, 2);
  const descriptionY = 32 + title.length * 24 + 4;
  const metadataY = description.length
    ? descriptionY + (description.length - 1) * 19 + 27
    : 32 + (title.length - 1) * 24 + 30;
  const height = metadataY + 22;
  const status = contributionStatus(entry);
  const body =
    icon(entry, 26, 15) +
    title
      .map((line, index) => text(64, 32 + index * 24, line, 17, ink, 600))
      .join("") +
    description
      .map((line, index) =>
        text(64, descriptionY + index * 19, line, 13, muted),
      )
      .join("") +
    text(
      64,
      metadataY,
      `${entry.kind === "pr" ? "PR" : "Related Issue"} #${entry.number} · ${entry.createdAt.slice(0, 10)}`,
      12,
      muted,
    ) +
    text(
      724,
      metadataY,
      status,
      12,
      entry.kind === "pr" && entry.merged === true ? purple : muted,
      600,
    ) +
    text(832, 32, "↗", 15, muted);
  return {
    svg: frame(
      height,
      body,
      `${entry.kind === "pr" ? "PR" : "Related Issue"} #${entry.number} · ${entry.title} · ${status}`,
    ),
    height,
  };
}

export function getReadmeFragments(document: ReadmeDocument): CardFragment[] {
  return document.groups.flatMap((group) => [
    {
      key: `repository:${group.repository.toLowerCase()}`,
      part: "repository" as const,
      repository: group.repository,
      targetUrl: group.url,
      alt: group.name,
      ...repositoryCard(group),
    },
    ...[...group.prs, ...group.issues].map((entry) => ({
      key: entry.id,
      part: "entry" as const,
      repository: group.repository,
      entry: entry.id,
      targetUrl: entry.url,
      alt: `${entry.kind === "pr" ? "PR" : "Related Issue"} #${entry.number}: ${entry.title} · ${contributionStatus(entry)}`,
      ...entryCard(entry),
    })),
  ]);
}

export function readmeSvgHeight(document: ReadmeDocument) {
  return (
    174 +
    getReadmeFragments(document).reduce(
      (sum, fragment) => sum + fragment.height + 8,
      0,
    ) +
    document.groups.length * 12
  );
}

export function renderReadmeSvg(document: ReadmeDocument) {
  let y = 136;
  const fragments = getReadmeFragments(document)
    .map((fragment) => {
      if (fragment.part === "repository") y += 12;
      const nested = fragment.svg.replace(
        "<svg xmlns=",
        `<svg x="24" y="${y}" xmlns=`,
      );
      y += fragment.height + 8;
      return nested;
    })
    .join("");
  const height = readmeSvgHeight(document);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="928" height="${height}" viewBox="0 0 928 ${height}" role="img"><title>${escapeXml(document.heading)}</title><desc>Selected public contributions. Projects: ${document.groups.length}. PRs: ${document.entries.filter((item) => item.kind === "pr").length}. Issues: ${document.entries.filter((item) => item.kind === "issue").length}.</desc><rect width="928" height="${height}" rx="16" fill="#fafafa"/><g font-family="Arial, Apple SD Gothic Neo, Malgun Gothic, sans-serif">${text(24, 35, "CONTRIBFOLIO / SELECTED WORK", 11, muted, 600)}${text(24, 77, lines(document.heading, 51)[0], 27, ink, 700)}${text(24, 108, `Selected public contributions · Source snapshot (UTC): ${document.fetchedAt.slice(0, 10)}${document.partial ? " · Partial collection" : ""}`, 12, muted)}</g>${fragments}</svg>`;
}

export function cardImageUrl(
  baseUrl: string,
  username: string,
  token: string,
  fragment: CardFragment,
) {
  const origin = publicSiteOrigin(baseUrl);
  if (!origin)
    throw new Error("GitHub에서 사용할 공개 HTTPS 배포 주소를 입력해주세요.");
  const params = new URLSearchParams({ config: token, part: fragment.part });
  if (fragment.part === "repository")
    params.set("repository", fragment.repository.toLowerCase());
  else params.set("entry", fragment.entry!);
  return `${origin}/api/github/users/${encodeURIComponent(username)}/card?${params}`;
}

function markdownText(value: string) {
  return escapeXml(value).replace(/[\\`*_[\]{}()!|#~]/g, "\\$&");
}

export function renderReadmeMarkdown(
  document: ReadmeDocument,
  baseUrl: string,
  token: string,
) {
  const fragments = getReadmeFragments(document);
  const output = [
    `## ${markdownText(document.heading)}`,
    "",
    `<sub>Selected public contributions only · Source snapshot (UTC): ${document.fetchedAt.slice(0, 10)}</sub>`,
    "",
  ];
  for (const group of document.groups) {
    output.push("<p>");
    for (const fragment of fragments.filter(
      (fragment) =>
        fragment.repository.toLowerCase() === group.repository.toLowerCase(),
    )) {
      output.push(
        `  <a href="${escapeXml(fragment.targetUrl)}"><img src="${escapeXml(cardImageUrl(baseUrl, document.username, token, fragment))}" alt="${escapeXml(fragment.alt)}" width="880" /></a><br />`,
      );
    }
    output.push("</p>", "");
  }
  output.push(
    "<details>",
    "<summary>Original contributions and full descriptions</summary>",
    "",
  );
  for (const group of document.groups) {
    output.push(`### ${markdownText(group.name)}`, "");
    for (const item of [...group.prs, ...group.issues]) {
      output.push(
        `- [${item.kind === "pr" ? "PR" : "Related Issue"} #${item.number} · ${markdownText(item.title)}](${item.url}) · ${contributionStatus(item)}`,
      );
      if (item.description) output.push(`  ${markdownText(item.description)}`);
    }
    output.push("");
  }
  output.push(
    "</details>",
    "",
    "<sub>Cards update through contribfolio. GitHub image caching may delay changes.</sub>",
    "",
  );
  return output.join("\n");
}

export function previewFilename(username: string) {
  return readmeFilename(username);
}
export { repositoryName };
