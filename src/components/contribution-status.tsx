import type { ContributionItem } from "@/lib/github/contributions";
import {
  contributionOcticon,
  contributionTone,
  octiconPaths,
  type ContributionTone,
  type OcticonName,
} from "@/lib/github/octicons";
import { contributionStatus } from "@/lib/github/readme-renderer";
import { cn } from "@/lib/utils";

type StatusItem = Pick<ContributionItem, "kind" | "merged" | "status">;

export const toneText: Record<ContributionTone, string> = {
  merged: "text-merged",
  open: "text-open",
  closed: "text-muted-foreground",
};

export function Octicon({
  name,
  paths,
  className,
}: {
  name?: OcticonName;
  paths?: readonly string[];
  className?: string;
}) {
  const shape = paths ?? (name ? octiconPaths(name) : []);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 16 16"
      width={16}
      height={16}
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
    >
      {shape.map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}

/** GitHub's own status icon, colored by state. */
export function StatusIcon({
  item,
  className,
}: {
  item: StatusItem;
  className?: string;
}) {
  const icon = contributionOcticon(item);
  return (
    <span
      className={cn("inline-flex", toneText[contributionTone(item)], className)}
      title={contributionStatus(item)}
      data-octicon={icon.name}
    >
      <Octicon paths={icon.paths} />
      <span className="sr-only">{contributionStatus(item)}</span>
    </span>
  );
}

export function ContributionStatus({ item }: { item: StatusItem }) {
  const icon = contributionOcticon(item);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 text-xs font-medium",
        toneText[contributionTone(item)],
      )}
    >
      <Octicon paths={icon.paths} />
      {contributionStatus(item)}
    </span>
  );
}
