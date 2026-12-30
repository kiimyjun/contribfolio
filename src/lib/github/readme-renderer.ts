import {
  encodeReadmeConfig,
  publicSiteOrigin,
  README_IMAGE_URL_LIMIT,
  type ReadmeConfig,
} from "@/lib/github/readme-config";
import {
  contributionOcticon,
  contributionTone,
  repositoryOcticon,
  type ContributionTone,
} from "@/lib/github/octicons";
import {
  parseContributionId,
  PORTFOLIO_DEFAULT_HEADING,
  repositoryName,
  type PortfolioSelection,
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
/**
 * `auto` follows the viewer's color scheme (light by default, dark through
 * `prefers-color-scheme`). `light` and `dark` pin one palette, for previews.
 */
export type CardScheme = "auto" | "light" | "dark";
export const README_CARD_WIDTH = 880;
export const README_OVERVIEW_WIDTH = 928;

const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";

// GitHub Primer colors, so cards sit naturally on a profile page.
const palette = {
  light: {
    fg: "#1f2328",
    mt: "#59636e",
    cv: "#ffffff",
    sf: "#f6f8fa",
    ln: "#d1d9e0",
    merged: "#8250df",
    open: "#1a7f37",
    closed: "#59636e",
  },
  dark: {
    fg: "#f0f6fc",
    mt: "#9198a1",
    cv: "#0d1117",
    sf: "#151b23",
    ln: "#3d444d",
    merged: "#ab7df8",
    open: "#3fb950",
    closed: "#9198a1",
  },
};
type Fill = "fg" | "mt" | "cv" | "sf";
const toneClass: Record<ContributionTone, string> = {
  merged: "tm",
  open: "to",
  closed: "tc",
};

function styleBlock(scheme: CardScheme) {
  if (scheme === "light") return "";
  const dark = palette.dark;
  const rules =
    `.fg{fill:${dark.fg}}.mt{fill:${dark.mt}}.cv{fill:${dark.cv}}.sf{fill:${dark.sf}}.ln{stroke:${dark.ln}}` +
    `.tm{fill:${dark.merged}}.to{fill:${dark.open}}.tc{fill:${dark.closed}}`;
  return `<style>${scheme === "dark" ? rules : `@media (prefers-color-scheme: dark){${rules}}`}</style>`;
}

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

type TextOptions = {
  size?: number;
  fill?: Fill;
  tone?: ContributionTone;
  weight?: number;
  anchor?: "start" | "middle" | "end";
};
function paint({ fill = "fg", tone }: Pick<TextOptions, "fill" | "tone">) {
  return tone
    ? `class="${toneClass[tone]}" fill="${palette.light[tone]}"`
    : `class="${fill}" fill="${palette.light[fill]}"`;
}
function textAttributes(x: number, y: number, options: TextOptions) {
  const { size = 14, weight = 400, anchor } = options;
  return `x="${x}" y="${y}" ${paint(options)} font-size="${size}"${weight === 400 ? "" : ` font-weight="${weight}"`}${anchor && anchor !== "start" ? ` text-anchor="${anchor}"` : ""}`;
}
function text(x: number, y: number, value: string, options: TextOptions = {}) {
  return `<text ${textAttributes(x, y, options)}>${escapeXml(value)}</text>`;
}
function tile(width: number, height: number, radius = 12) {
  return `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${radius}" class="sf ln" fill="${palette.light.sf}" stroke="${palette.light.ln}"/>`;
}

function characterUnits(character: string) {
  return character.codePointAt(0)! > 255 || /[MW@%mw]/.test(character)
    ? 2
    : /[A-Z]/.test(character)
      ? 1.5
      : 1;
}
function measure(value: string) {
  return Array.from(value).reduce(
    (sum, character) => sum + characterUnits(character),
    0,
  );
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
      width = measure(current);
    }
    if (!current && character === " ") continue;
    current += character;
    width += size;
  }
  if (current) result.push(current.trim());
  return result;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
function formatDate(value: string) {
  const date = new Date(value);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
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

function statusIcon(entry: ReadmeEntry, cx: number, cy: number) {
  const asset = contributionOcticon(entry);
  const tone = contributionTone(entry);
  const shape = asset.paths.map((path) => `<path d="${path}"/>`).join("");
  return (
    `<circle cx="${cx}" cy="${cy}" r="16" ${paint({ tone })} fill-opacity="0.12"/>` +
    `<g transform="translate(${cx - 8} ${cy - 8})" ${paint({ tone })} data-octicon="${asset.name}" data-status="${contributionStatus(entry)}">${shape}</g>`
  );
}

function pillWidth(label: string) {
  return Math.ceil(measure(label) * 6.6) + 24;
}
function pill(label: string, tone: ContributionTone, right: number, y: number) {
  const width = pillWidth(label);
  const x = right - width;
  return (
    `<rect x="${x}" y="${y}" width="${width}" height="22" rx="11" ${paint({ tone })} fill-opacity="0.12"/>` +
    text(x + width / 2, y + 15, label, {
      size: 12,
      weight: 600,
      tone,
      anchor: "middle",
    })
  );
}

type FragmentBody = { body: string; height: number; title: string };

/** "2 PRs · 1 merged · 1 related issue", with the numbers emphasized. */
function groupStats(group: ReadmeGroup) {
  const unknown = group.prs.some((item) => item.merged === null);
  const merged = group.prs.filter((item) => item.merged === true).length;
  const stats: [string, string][] = [
    [String(group.prs.length), group.prs.length === 1 ? "PR" : "PRs"],
  ];
  if (unknown || merged > 0)
    stats.push([unknown ? "—" : String(merged), "merged"]);
  if (group.issues.length)
    stats.push([
      String(group.issues.length),
      group.issues.length === 1 ? "related issue" : "related issues",
    ]);
  return {
    text: stats.map(([value, label]) => `${value} ${label}`).join(" · "),
    markup: stats
      .map(
        ([value, label], index) =>
          `${index ? " · " : ""}<tspan ${paint({ fill: "fg" })} font-weight="600">${escapeXml(value)}</tspan> ${escapeXml(label)}`,
      )
      .join(""),
  };
}

function repositoryIcon(x: number, y: number) {
  const icon = repositoryOcticon.paths
    .map((path) => `<path d="${path}"/>`)
    .join("");
  return `<g transform="translate(${x} ${y})" ${paint({ fill: "mt" })} data-octicon="${repositoryOcticon.name}">${icon}</g>`;
}

function repositoryBody(group: ReadmeGroup): FragmentBody {
  const height = 68;
  const { text: statsText, markup: statsMarkup } = groupStats(group);
  const right = README_CARD_WIDTH - 24;
  const nameUnits = Math.floor(
    (right - measure(statsText) * 6.8 - 24 - 70) / 9.4,
  );
  const body =
    tile(README_CARD_WIDTH, height) +
    `<rect x="18" y="16" width="36" height="36" rx="9" class="cv ln" fill="${palette.light.cv}" stroke="${palette.light.ln}"/>` +
    repositoryIcon(28, 26) +
    text(70, 40, lines(group.name, Math.max(nameUnits, 16))[0], {
      size: 17,
      weight: 600,
    }) +
    `<text ${textAttributes(right, 39, { size: 13, fill: "mt", anchor: "end" })}>${statsMarkup}</text>`;
  return { body, height, title: group.name };
}

function entryBody(entry: ReadmeEntry): FragmentBody {
  const status = contributionStatus(entry);
  const tone = contributionTone(entry);
  const right = README_CARD_WIDTH - 20;
  const left = 70;
  const title = lines(
    entry.title,
    Math.floor((right - pillWidth(status) - 16 - left) / 7.6),
    2,
  );
  const description = lines(
    entry.description,
    Math.floor((right - left) / 6.4),
    2,
  );
  let cursor = 34 + (title.length - 1) * 21;
  const descriptionY = cursor + 22;
  if (description.length) cursor = descriptionY + (description.length - 1) * 19;
  const metadataY = cursor + (description.length ? 21 : 22);
  const height = metadataY + 18;
  const label = `${entry.kind === "pr" ? "PR" : "Related Issue"} #${entry.number}`;
  const body =
    tile(README_CARD_WIDTH, height) +
    statusIcon(entry, 38, 30) +
    title
      .map((line, index) =>
        text(left, 34 + index * 21, line, { size: 15, weight: 600 }),
      )
      .join("") +
    description
      .map((line, index) =>
        text(left, descriptionY + index * 19, line, { size: 13, fill: "mt" }),
      )
      .join("") +
    text(left, metadataY, `${label} · ${formatDate(entry.createdAt)}`, {
      size: 12,
      fill: "mt",
    }) +
    pill(status, tone, right, 19);
  return { body, height, title: `${label} · ${entry.title} · ${status}` };
}

function standalone(part: FragmentBody, scheme: CardScheme) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${README_CARD_WIDTH}" height="${part.height}" viewBox="0 0 ${README_CARD_WIDTH} ${part.height}" role="img"><title>${escapeXml(part.title)}</title>${styleBlock(scheme)}<g font-family="${FONT}">${part.body}</g></svg>`;
}

function fragmentParts(document: ReadmeDocument) {
  return document.groups.flatMap((group) => [
    {
      key: `repository:${group.repository.toLowerCase()}`,
      part: "repository" as const,
      repository: group.repository,
      targetUrl: group.url,
      alt: group.name,
      ...repositoryBody(group),
    },
    ...[...group.prs, ...group.issues].map((entry) => ({
      key: entry.id,
      part: "entry" as const,
      repository: group.repository,
      entry: entry.id,
      targetUrl: entry.url,
      alt: `${entry.kind === "pr" ? "PR" : "Related Issue"} #${entry.number}: ${entry.title} · ${contributionStatus(entry)}`,
      ...entryBody(entry),
    })),
  ]);
}

export function getReadmeFragments(
  document: ReadmeDocument,
  scheme: CardScheme = "auto",
): CardFragment[] {
  return fragmentParts(document).map(({ body, title, ...fragment }) => ({
    ...fragment,
    svg: standalone({ body, title, height: fragment.height }, scheme),
  }));
}

/** One card per repository: a header row, then one compact line per PR or issue. */
export type RepositoryCard = {
  key: string;
  repository: string;
  name: string;
  targetUrl: string;
  alt: string;
  svg: string;
  height: number;
};

const CARD_HEADER = 52;
const CARD_ROW = 40;
const CARD_ROW_WITH_DESCRIPTION = 58;
const CARD_INSET = 16;

/** The author's pull requests in a repository, the target of its card. */
export function repositoryContributionsUrl(
  repository: string,
  username: string,
) {
  return `https://github.com/${repository}/pulls?q=${encodeURIComponent(`is:pr author:${username}`)}`;
}

function compactRow(entry: ReadmeEntry, y: number) {
  const status = contributionStatus(entry);
  const tone = contributionTone(entry);
  const asset = contributionOcticon(entry);
  const right = README_CARD_WIDTH - CARD_INSET;
  const left = 54;
  const badge = Math.ceil(measure(status) * 6) + 20;
  const badgeX = right - badge;
  const number = `#${entry.number}`;
  const numberRight = badgeX - 10;
  const titleRight = numberRight - measure(number) * 7 - 14;
  const cy = y + 20;
  const shape = asset.paths.map((path) => `<path d="${path}"/>`).join("");
  return (
    (y > CARD_HEADER
      ? `<line x1="${left}" y1="${y + 0.5}" x2="${right}" y2="${y + 0.5}" class="ln" stroke="${palette.light.ln}"/>`
      : "") +
    `<circle cx="30" cy="${cy}" r="12" ${paint({ tone })} fill-opacity="0.12"/>` +
    `<g transform="translate(23 ${cy - 7}) scale(0.875)" ${paint({ tone })} data-octicon="${asset.name}" data-status="${status}">${shape}</g>` +
    text(
      left,
      y + 25,
      lines(entry.title, Math.floor((titleRight - left) / 6.9))[0],
      { size: 14, weight: 600 },
    ) +
    (entry.description
      ? text(
          left,
          y + 43,
          lines(entry.description, Math.floor((right - left) / 6.2))[0],
          { size: 12, fill: "mt" },
        )
      : "") +
    text(numberRight, y + 25, number, { size: 12, fill: "mt", anchor: "end" }) +
    `<rect x="${badgeX}" y="${y + 10}" width="${badge}" height="20" rx="10" ${paint({ tone })} fill-opacity="0.12"/>` +
    text(badgeX + badge / 2, y + 24, status, {
      size: 11,
      weight: 600,
      tone,
      anchor: "middle",
    })
  );
}

function groupedBody(group: ReadmeGroup): FragmentBody {
  const stats = groupStats(group);
  const right = README_CARD_WIDTH - CARD_INSET;
  let y = CARD_HEADER;
  const rows = [...group.prs, ...group.issues]
    .map((entry) => {
      const row = compactRow(entry, y);
      y += entry.description ? CARD_ROW_WITH_DESCRIPTION : CARD_ROW;
      return row;
    })
    .join("");
  const height = y + 4;
  const nameUnits = Math.floor(
    (right - measure(stats.text) * 6.4 - 20 - 54) / 8.5,
  );
  const body =
    tile(README_CARD_WIDTH, height) +
    `<rect x="16" y="12" width="28" height="28" rx="7" class="cv ln" fill="${palette.light.cv}" stroke="${palette.light.ln}"/>` +
    repositoryIcon(22, 18) +
    text(54, 31, lines(group.name, Math.max(nameUnits, 16))[0], {
      size: 15,
      weight: 600,
    }) +
    `<text ${textAttributes(right, 31, { size: 12, fill: "mt", anchor: "end" })}>${stats.markup}</text>` +
    `<line x1="1" y1="${CARD_HEADER - 0.5}" x2="${README_CARD_WIDTH - 1}" y2="${CARD_HEADER - 0.5}" class="ln" stroke="${palette.light.ln}"/>` +
    rows;
  return { body, height, title: `${group.name} · ${stats.text}` };
}

function groupedParts(document: ReadmeDocument) {
  return document.groups.map((group) => ({
    key: `repository:${group.repository.toLowerCase()}`,
    repository: group.repository,
    name: group.name,
    targetUrl: repositoryContributionsUrl(group.repository, document.username),
    ...groupedBody(group),
  }));
}

export function getRepositoryCards(
  document: ReadmeDocument,
  scheme: CardScheme = "auto",
): RepositoryCard[] {
  return groupedParts(document).map(({ body, title, ...card }) => ({
    ...card,
    alt: title,
    svg: standalone({ body, title, height: card.height }, scheme),
  }));
}

const OVERVIEW_PADDING = 24;
const OVERVIEW_CONTENT_TOP = 116;

function overviewLayout(document: ReadmeDocument) {
  let y = OVERVIEW_CONTENT_TOP;
  const placed = groupedParts(document).map((card, index) => {
    if (index) y += 12;
    const top = y;
    y += card.height;
    return { ...card, y: top };
  });
  return { placed, height: y + OVERVIEW_PADDING };
}

export function readmeSvgHeight(document: ReadmeDocument) {
  return overviewLayout(document).height;
}

export function renderReadmeSvg(
  document: ReadmeDocument,
  scheme: CardScheme = "auto",
) {
  const { placed, height } = overviewLayout(document);
  const width = README_OVERVIEW_WIDTH;
  const prs = document.entries.filter((item) => item.kind === "pr");
  const issues = document.entries.length - prs.length;
  const merged = prs.some((item) => item.merged === null)
    ? "—"
    : String(prs.filter((item) => item.merged === true).length);
  const stats: [string, string][] = [
    [
      String(document.groups.length),
      document.groups.length === 1 ? "Project" : "Projects",
    ],
    [String(prs.length), prs.length === 1 ? "PR" : "PRs"],
    [merged, "Merged"],
  ];
  const statsMarkup = stats
    .map(([value, label], index) => {
      const x = width - OVERVIEW_PADDING - (stats.length - 1 - index) * 88;
      return (
        text(x, 48, value, { size: 26, weight: 700, anchor: "end" }) +
        text(x, 70, label, { size: 12, fill: "mt", anchor: "end" })
      );
    })
    .join("");
  const headingRight = width - OVERVIEW_PADDING - (stats.length - 1) * 88 - 90;
  const header =
    text(
      OVERVIEW_PADDING,
      58,
      lines(
        document.heading,
        Math.floor((headingRight - OVERVIEW_PADDING) / 14),
      )[0],
      { size: 26, weight: 700 },
    ) +
    statsMarkup +
    `<line x1="${OVERVIEW_PADDING}" y1="92.5" x2="${width - OVERVIEW_PADDING}" y2="92.5" class="ln" stroke="${palette.light.ln}"/>`;
  const fragments = placed
    .map(
      (fragment) =>
        `<svg x="${OVERVIEW_PADDING}" y="${fragment.y}" width="${README_CARD_WIDTH}" height="${fragment.height}" viewBox="0 0 ${README_CARD_WIDTH} ${fragment.height}">${fragment.body}</svg>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><title>${escapeXml(document.heading)}</title><desc>Selected public contributions. Projects: ${document.groups.length}. PRs: ${prs.length}. Issues: ${issues}.</desc>${styleBlock(scheme)}<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="16" class="cv ln" fill="${palette.light.cv}" stroke="${palette.light.ln}"/><g font-family="${FONT}">${header}${fragments}</g></svg>`;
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

export type ReadmeLayout = "linked" | "overview";

function cardAddress(
  origin: string,
  username: string,
  query: string,
  config: ReadmeConfig,
  subject: string,
  advice: string,
) {
  const url = `${origin}/api/github/users/${username}/card?${query}&config=${encodeReadmeConfig(config, Infinity)}`;
  if (url.length > README_IMAGE_URL_LIMIT)
    throw new Error(
      `${subject} 주소가 ${url.length.toLocaleString("en-US")}자로 GitHub에서 표시할 수 있는 ${README_IMAGE_URL_LIMIT.toLocaleString("en-US")}자를 넘었어요. ${advice}`,
    );
  return url;
}

/**
 * Markdown to paste into a README: one line for the whole portfolio, or one
 * clickable line per repository. The images are drawn by the card API.
 */
export function renderCardMarkdown(
  document: ReadmeDocument,
  selections: PortfolioSelection[],
  siteUrl: string,
  layout: ReadmeLayout,
) {
  const origin = publicSiteOrigin(siteUrl);
  if (!origin)
    throw new Error(
      "공개 HTTPS 배포 주소가 없어 Markdown을 만들 수 없어요. NEXT_PUBLIC_SITE_URL 설정을 확인해주세요.",
    );
  if (layout === "overview")
    return `![Contributions](${cardAddress(
      origin,
      document.username,
      "part=overview",
      { heading: document.heading, selections },
      "전체 이미지",
      "직접 바꾼 제목과 설명을 줄이거나 저장소별 카드를 선택해주세요.",
    )})\n`;
  return document.groups
    .map((group) => {
      const url = cardAddress(
        origin,
        document.username,
        `part=grouped&repository=${group.repository}`,
        {
          heading: PORTFOLIO_DEFAULT_HEADING,
          selections: selections.filter(
            (item) =>
              parseContributionId(item.id).repository ===
              group.repository.toLowerCase(),
          ),
        },
        `${group.name} 카드`,
        "이 저장소에서 직접 바꾼 제목과 설명을 줄여주세요.",
      );
      return `[![${markdownText(group.name)}](${url})](${repositoryContributionsUrl(group.repository, document.username)})\n`;
    })
    .join("\n");
}

export function renderReadmeMarkdown(
  document: ReadmeDocument,
  baseUrl: string,
  token: string,
) {
  return renderReadmeWithImages(document, (fragment) =>
    cardImageUrl(baseUrl, document.username, token, fragment),
  );
}

type ReadmeImage = { href: string; src: string; alt: string };

function readmeMarkdown(
  document: ReadmeDocument,
  imagesFor: (group: ReadmeGroup) => ReadmeImage[],
) {
  const output = [`## ${markdownText(document.heading)}`, ""];
  for (const group of document.groups) {
    output.push("<p>");
    for (const image of imagesFor(group))
      output.push(
        `  <a href="${escapeXml(image.href)}"><img src="${escapeXml(image.src)}" alt="${escapeXml(image.alt)}" width="880" /></a><br />`,
      );
    output.push("</p>", "");
  }
  return output.join("\n");
}

/** Legacy layout: a header image plus one image per PR or issue. */
export function renderReadmeWithImages(
  document: ReadmeDocument,
  imageUrl: (fragment: CardFragment) => string,
) {
  const fragments = getReadmeFragments(document);
  return readmeMarkdown(document, (group) =>
    fragments
      .filter(
        (fragment) =>
          fragment.repository.toLowerCase() === group.repository.toLowerCase(),
      )
      .map((fragment) => ({
        href: fragment.targetUrl,
        src: imageUrl(fragment),
        alt: fragment.alt,
      })),
  );
}

/** One image per repository, linked to the author's pull requests in it. */
export function renderGroupedReadme(
  document: ReadmeDocument,
  imageUrl: (card: RepositoryCard) => string,
) {
  const cards = getRepositoryCards(document);
  return readmeMarkdown(document, (group) =>
    cards
      .filter(
        (card) =>
          card.repository.toLowerCase() === group.repository.toLowerCase(),
      )
      .map((card) => ({
        href: card.targetUrl,
        src: imageUrl(card),
        alt: card.alt,
      })),
  );
}

export { repositoryName };
