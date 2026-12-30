import Link from "next/link";
import { Octicon } from "@/components/contribution-status";
import { cn } from "@/lib/utils";

export function Logo({
  className,
  compact = false,
}: {
  className?: string;
  /** Shows only the mark on phones, to leave room for a crowded header. */
  compact?: boolean;
}) {
  return (
    <Link
      href="/"
      className={cn(
        "flex shrink-0 items-center gap-2.5 rounded-md text-base font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring",
        className,
      )}
    >
      <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#c4a5ff] to-merged text-[#140a26]">
        <Octicon name="git-merge" className="size-3.5" />
      </span>
      <span className={cn(compact && "sr-only sm:not-sr-only")}>
        contribfolio
      </span>
    </Link>
  );
}
