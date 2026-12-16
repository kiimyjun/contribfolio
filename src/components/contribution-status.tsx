import {
  CircleDot,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
} from "lucide-react";
import type { ContributionItem } from "@/lib/github/contributions";
import { contributionStatus } from "@/lib/github/readme-renderer";

export function ContributionStatus({
  item,
}: {
  item: Pick<ContributionItem, "kind" | "merged" | "status">;
}) {
  const Icon =
    item.kind === "issue"
      ? CircleDot
      : item.merged === true
        ? GitMerge
        : item.status === "closed"
          ? GitPullRequestClosed
          : GitPullRequest;
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium ${item.kind === "pr" && item.merged === true ? "text-[#a371f7]" : "text-muted-foreground"}`}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {contributionStatus(item)}
    </span>
  );
}
