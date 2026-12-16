import {
  createReadmeDocument,
  getDefaultSelections,
  selectionFor,
} from "../src/lib/github/portfolio.ts";

export function pr(number, overrides = {}) {
  const repository = overrides.repository ?? "community/project";
  return {
    id: `pr:${repository.toLowerCase()}#${number}`,
    repository,
    repositoryUrl: `https://github.com/${repository}`,
    number,
    title: `Contribution ${number}`,
    kind: "pr",
    status: "merged",
    merged: true,
    url: `https://github.com/${repository}/pull/${number}`,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-02T00:00:00Z",
    mergedAt: "2026-12-02T00:00:00Z",
    ...overrides,
  };
}
export function issue(number, overrides = {}) {
  const repository = overrides.repository ?? "community/project";
  return {
    ...pr(number, overrides),
    id: `issue:${repository.toLowerCase()}#${number}`,
    kind: "issue",
    status: "open",
    merged: false,
    mergedAt: null,
    url: `https://github.com/${repository}/issues/${number}`,
    ...overrides,
  };
}
export function category(items) {
  return {
    items,
    coverage: {
      status: "complete",
      matchedCount: items.length,
      collectedCount: items.length,
      limit: 200,
      incompleteResults: false,
      omittedCount: 0,
      fetchedAt: "2026-12-03T00:00:00Z",
    },
  };
}
export function portfolio(prs = [pr(1), pr(2), pr(3)], issues = [issue(101)]) {
  return { username: "KiimyJun", prs: category(prs), issues: category(issues) };
}
export function document(data = portfolio(), items) {
  return createReadmeDocument(
    data,
    items ? items.map(selectionFor) : getDefaultSelections(data),
    "Open Source Contributions",
  );
}
