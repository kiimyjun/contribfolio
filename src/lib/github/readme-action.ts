import type { ReadmeDocument } from "@/lib/github/portfolio";
import {
  parseContributionId,
  REPOSITORY_PATTERN,
} from "@/lib/github/portfolio";
import { encodeReadmeConfig } from "@/lib/github/readme-config";
import {
  renderReadmeWithImages,
  type CardFragment,
} from "@/lib/github/readme-renderer";

export const ACTION_CONFIG_LIMIT = 24000;
export const ACTION_OUTPUT_DIRECTORY = "profile-contribfolio";
export const ACTION_WORKFLOW_PATH = ".github/workflows/contribfolio.yml";
export const DEFAULT_ACTION_REF = "actions-v1";
export type ReadmeLayout = "linked" | "overview";

export function normalizeActionRef(ref: string | undefined) {
  return ref && /^[a-f\d]{40}$/i.test(ref)
    ? ref.toLowerCase()
    : DEFAULT_ACTION_REF;
}

export function cardArtifactPath(
  fragment: Pick<CardFragment, "part" | "repository" | "entry">,
) {
  const repository = fragment.repository.toLowerCase();
  if (
    !REPOSITORY_PATTERN.test(repository) ||
    repository.split("/").some((part) => part === "." || part === "..")
  )
    throw new Error("Invalid repository image path");
  const filename =
    fragment.part === "repository"
      ? "repository.svg"
      : (() => {
          const entry = parseContributionId(fragment.entry!);
          return `${entry.kind}-${entry.number}.svg`;
        })();
  return `${repository}/${filename}`;
}

export function renderActionReadme(
  document: ReadmeDocument,
  layout: ReadmeLayout = "linked",
) {
  if (layout === "overview")
    return `![Open Source Contributions](./${ACTION_OUTPUT_DIRECTORY}/contributions.svg)\n`;
  return renderReadmeWithImages(
    document,
    (fragment) => `./${ACTION_OUTPUT_DIRECTORY}/${cardArtifactPath(fragment)}`,
    "Cards update daily with GitHub Actions.",
  );
}

export function renderActionWorkflow(
  document: ReadmeDocument,
  ref = DEFAULT_ACTION_REF,
) {
  const config = encodeReadmeConfig(
    {
      heading: document.heading,
      selections: document.entries.map(({ id, title, description }) => ({
        id,
        title,
        description,
      })),
    },
    ACTION_CONFIG_LIMIT,
  );
  return `name: Update contribfolio cards

on:
  schedule:
    - cron: "17 18 * * *"
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: contribfolio-\${{ github.ref }}
  cancel-in-progress: false

jobs:
  update-cards:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v6
      - uses: kiimyjun/contribfolio@${normalizeActionRef(ref)}
        with:
          github-token: \${{ secrets.GITHUB_TOKEN }}
          username: ${JSON.stringify(document.username)}
          config: ${config}
      - name: Commit card images
        run: |
          git add -- ${ACTION_OUTPUT_DIRECTORY}
          if git diff --cached --quiet; then
            exit 0
          fi
          git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -m "chore: update contribfolio cards"
          git push
`;
}
