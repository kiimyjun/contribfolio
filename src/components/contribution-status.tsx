import type { ContributionItem } from "@/lib/github/contributions";
import { contributionOcticon } from "@/lib/github/octicons";
import { contributionStatus } from "@/lib/github/readme-renderer";

export function ContributionStatus({
  item,
  appearance = "dark",
}: {
  item: Pick<ContributionItem, "kind" | "merged" | "status">;
  appearance?: "dark" | "light";
}) {
  const icon = contributionOcticon(item);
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
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 16 16"
        width={16}
        height={16}
        fill="currentColor"
        aria-hidden="true"
        className="size-4 shrink-0"
        data-octicon={icon.name}
      >
        {icon.paths.map((path) => (
          <path key={path} d={path} />
        ))}
      </svg>
      {contributionStatus(item)}
    </span>
  );
}
