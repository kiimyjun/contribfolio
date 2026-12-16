import Image from "next/image";
import type { ReadmeDocument } from "@/lib/github/portfolio";
import {
  getReadmeFragments,
  renderReadmeSvg,
  readmeSvgHeight,
} from "@/lib/github/readme-renderer";
import type { ReadmeLayout } from "@/lib/github/readme-action";

export function ReadmePreview({
  document,
  layout = "linked",
}: {
  document: ReadmeDocument;
  layout?: ReadmeLayout;
}) {
  if (layout === "overview")
    return (
      <Image
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderReadmeSvg(document))}`}
        width={928}
        height={readmeSvgHeight(document)}
        unoptimized
        alt={document.heading}
        className="h-auto w-full rounded-xl"
      />
    );
  const fragments = getReadmeFragments(document);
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
          className="space-y-2"
        >
          {fragments
            .filter(
              (fragment) =>
                fragment.repository.toLowerCase() ===
                group.repository.toLowerCase(),
            )
            .map((fragment) => (
              <a
                key={fragment.key}
                href={fragment.targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={
                  fragment.part === "repository"
                    ? `${group.name} 저장소 열기`
                    : `${group.name} ${fragment.alt} 원문 열기`
                }
                className="block overflow-hidden rounded-xl transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-700"
              >
                <Image
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(fragment.svg)}`}
                  width={880}
                  height={fragment.height}
                  unoptimized
                  alt={fragment.alt}
                  className="h-auto w-full"
                />
              </a>
            ))}
        </section>
      ))}
    </div>
  );
}
