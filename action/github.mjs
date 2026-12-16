import { parseContributionId } from "../src/lib/github/portfolio.ts";

function validDate(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export async function loadSelectedContributions(
  username,
  selections,
  token,
  request = fetch,
) {
  if (!token?.trim())
    throw new Error(
      "A GitHub token is required. Use secrets.GITHUB_TOKEN in the workflow.",
    );
  async function get(path) {
    let response;
    try {
      response = await request(`https://api.github.com${path}`, {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token.trim()}`,
          "User-Agent": "contribfolio-action",
          "X-GitHub-Api-Version": "2026-03-10",
        },
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new Error(
        "Could not reach the GitHub API. Run the workflow again later.",
      );
    }
    if (!response.ok)
      throw new Error(
        `GitHub API returned ${response.status}. Check that the selected contributions are public and available.`,
      );
    try {
      return await response.json();
    } catch {
      throw new Error("GitHub returned an invalid response.");
    }
  }
  const repositories = new Map();
  function repository(name) {
    if (name.split("/")[0] === username)
      throw new Error(
        "Select contributions to repositories owned by other users or organizations.",
      );
    if (!repositories.has(name))
      repositories.set(
        name,
        (async () => {
          const project = await get(`/repos/${name}`);
          if (
            project.private !== false ||
            (project.visibility && project.visibility !== "public") ||
            project.full_name?.toLowerCase() !== name
          )
            throw new Error(
              "Only verified public repositories can appear in contribution cards.",
            );
          return project;
        })(),
      );
    return repositories.get(name);
  }
  const items = await Promise.all(
    selections.map(async (selection) => {
      const target = parseContributionId(selection.id);
      const project = await repository(target.repository);
      const item = await get(
        `/repos/${target.repository}/${target.kind === "pr" ? "pulls" : "issues"}/${target.number}`,
      );
      if (
        item.number !== target.number ||
        typeof item.title !== "string" ||
        !["open", "closed"].includes(item.state) ||
        !validDate(item.created_at) ||
        !validDate(item.updated_at)
      )
        throw new Error(
          "The selected contribution has invalid public metadata.",
        );
      if (target.kind === "pr") {
        if (
          item.user?.login?.toLowerCase() !== username ||
          item.base?.repo?.private !== false ||
          item.base.repo.full_name?.toLowerCase() !== target.repository
        )
          throw new Error(
            "The selected PR must be public and authored by the configured user.",
          );
      } else if (item.pull_request) {
        throw new Error("A pull request cannot be added as a related issue.");
      }
      const merged =
        target.kind === "issue"
          ? false
          : validDate(item.merged_at)
            ? true
            : item.merged_at === null || item.state === "open"
              ? false
              : null;
      return {
        id: selection.id.toLowerCase(),
        repository: project.full_name,
        repositoryUrl: `https://github.com/${project.full_name}`,
        kind: target.kind,
        number: target.number,
        title: item.title,
        status: merged === true ? "merged" : item.state,
        merged,
        mergedAt: merged === true ? item.merged_at : null,
        url: `https://github.com/${project.full_name}/${target.kind === "pr" ? "pull" : "issues"}/${target.number}`,
        createdAt: item.created_at,
        updatedAt: item.updated_at,
      };
    }),
  );
  const fetchedAt = new Date().toISOString();
  function category(kind) {
    const selected = items.filter((item) => item.kind === kind);
    return {
      items: selected,
      coverage: {
        status: "complete",
        fetchedAt,
        matchedCount: selected.length,
        collectedCount: selected.length,
        limit: 12,
        incompleteResults: false,
        omittedCount: 0,
      },
    };
  }
  return { username, prs: category("pr"), issues: category("issue") };
}
