import {
  parseContributionId,
  PORTFOLIO_DEFAULT_HEADING,
  PORTFOLIO_DESCRIPTION_LIMIT,
  PORTFOLIO_ISSUE_LIMIT,
  PORTFOLIO_SELECTION_LIMIT,
  PORTFOLIO_TITLE_LIMIT,
  singleLine,
  type PortfolioSelection,
} from "@/lib/github/portfolio";

export const README_CONFIG_LIMIT = 6000;
/**
 * GitHub serves README images through a proxy that hex-encodes the address and
 * answers 414 once its own URL passes about 8 KB. Addresses of 3,976 characters
 * still load there and 4,328 do not (measured 2026-12-29).
 */
export const README_IMAGE_URL_LIMIT = 3900;
export type ReadmeConfig = {
  heading: string;
  selections: PortfolioSelection[];
};

function validate(heading: unknown, rows: unknown): ReadmeConfig {
  if (
    typeof heading !== "string" ||
    heading.length > 192 ||
    !Array.isArray(rows) ||
    rows.length > PORTFOLIO_SELECTION_LIMIT + PORTFOLIO_ISSUE_LIMIT
  )
    throw new Error("Invalid card configuration");
  const selections = rows.map((row: unknown) => {
    if (
      !Array.isArray(row) ||
      row.length !== 3 ||
      row.some((item) => typeof item !== "string") ||
      row[0].length > 200 ||
      Array.from(row[1]).length > PORTFOLIO_TITLE_LIMIT ||
      Array.from(row[2]).length > PORTFOLIO_DESCRIPTION_LIMIT
    )
      throw new Error("Invalid card entry");
    parseContributionId(row[0]);
    return {
      id: row[0].toLowerCase(),
      title: singleLine(row[1], PORTFOLIO_TITLE_LIMIT),
      description: singleLine(row[2], PORTFOLIO_DESCRIPTION_LIMIT),
    };
  });
  const prs = selections.filter(
    (item) => parseContributionId(item.id).kind === "pr",
  );
  const repositories = new Set(
    prs.map((item) => parseContributionId(item.id).repository),
  );
  if (
    !prs.length ||
    prs.length > PORTFOLIO_SELECTION_LIMIT ||
    selections.length - prs.length > PORTFOLIO_ISSUE_LIMIT ||
    new Set(selections.map((item) => item.id)).size !== selections.length ||
    selections.some(
      (item) => !repositories.has(parseContributionId(item.id).repository),
    )
  )
    throw new Error("Invalid card selection");
  return {
    heading: singleLine(heading, 48) || PORTFOLIO_DEFAULT_HEADING,
    selections,
  };
}

/**
 * Version 1, still found in existing READMEs and workflows:
 *   [1, heading, [[id, title, description], ...]]
 * Version 2 names each repository once and leaves out defaults:
 *   [2, [[repository, prs, issues?], ...], heading?]
 * where an item is its number, or [number, title, description?] once edited.
 */
type CompactItem = number | [number, string] | [number, string, string];
type CompactGroup =
  [string, CompactItem[]] | [string, CompactItem[], CompactItem[]];

function compact({ heading, selections }: ReadmeConfig) {
  const items = selections.map((item) => ({
    ...item,
    ...parseContributionId(item.id),
  }));
  const groups = new Map<string, { pr: CompactItem[]; issue: CompactItem[] }>();
  // Cards order repositories by their first PR, so PRs decide the group order.
  for (const { kind, repository, number, title, description } of [
    ...items.filter((item) => item.kind === "pr"),
    ...items.filter((item) => item.kind === "issue"),
  ]) {
    const group = groups.get(repository) ?? { pr: [], issue: [] };
    group[kind].push(
      description
        ? [number, title, description]
        : title
          ? [number, title]
          : number,
    );
    groups.set(repository, group);
  }
  const rows = [...groups].map(([repository, { pr, issue }]): CompactGroup =>
    issue.length ? [repository, pr, issue] : [repository, pr],
  );
  return heading === PORTFOLIO_DEFAULT_HEADING ? [2, rows] : [2, rows, heading];
}

function expand(groups: unknown) {
  if (!Array.isArray(groups)) throw new Error("Invalid card configuration");
  return groups.flatMap((group: unknown) => {
    if (
      !Array.isArray(group) ||
      group.length < 2 ||
      group.length > 3 ||
      typeof group[0] !== "string" ||
      !group.slice(1).every(Array.isArray)
    )
      throw new Error("Invalid card group");
    const [repository, prs, issues = []] = group;
    return [
      ...prs.map((item: unknown) => expandItem("pr", repository, item)),
      ...issues.map((item: unknown) => expandItem("issue", repository, item)),
    ];
  });
}

function expandItem(kind: string, repository: string, item: unknown) {
  const [number, title = "", description = "", ...rest] = Array.isArray(item)
    ? item
    : [item];
  if (typeof number !== "number" || rest.length)
    throw new Error("Invalid card entry");
  return [`${kind}:${repository}#${number}`, title, description];
}

function parse(value: unknown): ReadmeConfig {
  if (Array.isArray(value)) {
    if (value[0] === 1 && value.length === 3)
      return validate(value[1], value[2]);
    if (value[0] === 2 && (value.length === 2 || value.length === 3))
      return validate(value[2] ?? "", expand(value[1]));
  }
  throw new Error("Invalid card configuration");
}

export function encodeReadmeConfig(
  config: ReadmeConfig,
  limit = README_CONFIG_LIMIT,
) {
  const valid = validate(
    config.heading,
    config.selections.map((item) => [item.id, item.title, item.description]),
  );
  const bytes = new TextEncoder().encode(JSON.stringify(compact(valid)));
  const token = btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
  if (token.length > limit)
    throw new Error(
      "공유 코드가 너무 길어요. 선택한 항목이나 설명 길이를 줄여주세요.",
    );
  return token;
}

export function decodeReadmeConfig(token: string, limit = README_CONFIG_LIMIT) {
  if (!token || token.length > limit || !/^[a-z\d_-]+$/i.test(token))
    throw new Error("Invalid card configuration");
  const bytes = Uint8Array.from(
    atob(token.replaceAll("-", "+").replaceAll("_", "/")),
    (char) => char.charCodeAt(0),
  );
  return parse(
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
  );
}

export function publicSiteOrigin(value: string) {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase();
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      !host.includes(".") ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      /^\d+(\.\d+){3}$/.test(host) ||
      host.includes(":")
    )
      return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function resolveReadmeSiteOrigin({
  configuredUrl,
  productionHostname,
  requestOrigin,
}: {
  configuredUrl?: string;
  productionHostname?: string;
  requestOrigin?: string;
}) {
  return (
    publicSiteOrigin(configuredUrl ?? "") ??
    publicSiteOrigin(
      productionHostname ? `https://${productionHostname.trim()}` : "",
    ) ??
    publicSiteOrigin(requestOrigin ?? "")
  );
}
