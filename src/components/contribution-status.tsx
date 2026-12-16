import {
  CircleCheck,
  CircleDot,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
} from "lucide-react";
import type { ContributionItem } from "@/lib/github/contributions";
import { contributionStatus } from "@/lib/github/readme-renderer";

export function ContributionStatus({
  item,
  appearance = "dark",
}: {
  item: Pick<ContributionItem, "kind" | "merged" | "status">;
  appearance?: "dark" | "light";
}) {
  const Icon =
    item.kind === "issue"
      ? item.status === "closed"
        ? CircleCheck
        : CircleDot
      : item.merged === true
        ? GitMerge
        : item.status === "closed"
          ? GitPullRequestClosed
          : GitPullRequest;
  const color =
    item.kind === "pr" && item.merged === true
      ? appearance === "light"
        ? "text-[#8250df]"
        : "text-[#a371f7]"
      : appearance === "light"
        ? "text-neutral-500"
        : "text-muted-foreground";
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${color}`}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {contributionStatus(item)}
    </span>
  );
}
