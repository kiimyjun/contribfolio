import {
  parseContributionId,
  PORTFOLIO_ISSUE_LIMIT,
  PORTFOLIO_SELECTION_LIMIT,
  singleLine,
  type PortfolioSelection,
} from "@/lib/github/portfolio";

export const README_CONFIG_LIMIT = 6000;
export type ReadmeConfig = {
  heading: string;
  selections: PortfolioSelection[];
};

function validate(value: unknown): ReadmeConfig {
  if (
    !Array.isArray(value) ||
    value.length !== 3 ||
    value[0] !== 1 ||
    typeof value[1] !== "string" ||
    value[1].length > 192 ||
    !Array.isArray(value[2]) ||
    value[2].length > PORTFOLIO_SELECTION_LIMIT + PORTFOLIO_ISSUE_LIMIT
  )
    throw new Error("Invalid card configuration");
  const selections = value[2].map((row: unknown) => {
    if (
      !Array.isArray(row) ||
      row.length !== 3 ||
      row.some((item) => typeof item !== "string") ||
      row[0].length > 200 ||
      Array.from(row[1]).length > 120 ||
      Array.from(row[2]).length > 140
    )
      throw new Error("Invalid card entry");
    parseContributionId(row[0]);
    return {
      id: row[0].toLowerCase(),
      title: singleLine(row[1], 120),
      description: singleLine(row[2], 140),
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
    heading: singleLine(value[1], 48) || "Open Source Contributions",
    selections,
  };
}

export function encodeReadmeConfig(
  config: ReadmeConfig,
  limit = README_CONFIG_LIMIT,
) {
  const raw = [
    1,
    config.heading,
    config.selections.map((item) => [item.id, item.title, item.description]),
  ];
  validate(raw);
  const bytes = new TextEncoder().encode(JSON.stringify(raw));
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
  return validate(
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
