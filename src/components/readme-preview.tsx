import { ArrowUpRight } from "lucide-react";
import { ContributionStatus } from "@/components/contribution-status";
import type { ReadmeDocument } from "@/lib/github/portfolio";

export function ReadmePreview({ document }: { document: ReadmeDocument }) {
  return (
    <div className="space-y-6 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-neutral-900 sm:p-6">
      <div>
        <p className="text-[10px] font-semibold tracking-[0.18em] text-neutral-500">
          CONTRIBFOLIO / SELECTED WORK
        </p>
        <h4 className="mt-3 text-xl font-semibold tracking-tight break-words sm:text-2xl">
          {document.heading}
        </h4>
        <p className="mt-2 text-xs leading-5 text-neutral-500">
          {document.groups.length} projects ·{" "}
          {document.entries.filter((entry) => entry.kind === "pr").length} PRs
          {document.entries.some((entry) => entry.kind === "issue") &&
            ` · ${document.entries.filter((entry) => entry.kind === "issue").length} related issues`}
        </p>
      </div>
      {document.groups.map((group) => (
        <section
          key={group.repository}
          aria-label={`${group.name} README 카드`}
          className="overflow-hidden rounded-xl border border-neutral-200 bg-white"
        >
          <a
            href={group.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${group.name} 저장소 열기`}
            className="group flex items-center justify-between gap-4 p-5 transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-neutral-700 sm:p-6"
          >
            <div className="min-w-0">
              <p className="text-[10px] font-semibold tracking-[0.16em] text-neutral-500">
                REPOSITORY
              </p>
              <h5 className="mt-2 text-lg font-semibold tracking-tight break-all sm:text-xl">
                {group.name}
              </h5>
              <p className="mt-2 text-xs leading-5 text-neutral-500">
                {group.prs.length} {group.prs.length === 1 ? "PR" : "PRs"} ·{" "}
                {group.prs.some((entry) => entry.merged === null)
                  ? "—"
                  : group.prs.filter((entry) => entry.merged === true)
                      .length}{" "}
                merged
                {group.issues.length > 0 &&
                  ` · ${group.issues.length} related ${group.issues.length === 1 ? "issue" : "issues"}`}
              </p>
            </div>
            <ArrowUpRight
              aria-hidden="true"
              className="size-5 shrink-0 text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            />
          </a>
          {[...group.prs, ...group.issues].map((entry) => (
            <a
              key={entry.id}
              href={entry.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${group.name} ${entry.kind === "pr" ? "PR" : "Issue"} #${entry.number}: ${entry.title} 원문 열기`}
              className="group block space-y-2 border-t border-neutral-200 p-5 transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-neutral-700 sm:px-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <span className="text-xs text-neutral-500">
                  {entry.kind === "pr" ? "PR" : "Related Issue"} #{entry.number}
                </span>
                <ContributionStatus item={entry} appearance="light" />
              </div>
              <p className="text-sm leading-6 font-medium break-words sm:text-base">
                {entry.title}
              </p>
              {entry.description && (
                <p className="text-sm leading-6 break-words text-neutral-500">
                  {entry.description}
                </p>
              )}
              <div className="flex items-center justify-between gap-3 text-neutral-400">
                <time dateTime={entry.createdAt} className="text-xs">
                  {entry.createdAt.slice(0, 10)}
                </time>
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </div>
            </a>
          ))}
        </section>
      ))}
    </div>
  );
}
