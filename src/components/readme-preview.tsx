import Image from "next/image";
import { BookOpen } from "lucide-react";
import type { ReadmeDocument } from "@/lib/github/portfolio";
import {
  contributionStatus,
  getRepositoryCards,
  README_CARD_WIDTH,
  README_OVERVIEW_WIDTH,
  readmeSvgHeight,
  renderReadmeSvg,
} from "@/lib/github/readme-renderer";
import type { ReadmeLayout } from "@/lib/github/readme-action";
import { cn } from "@/lib/utils";

function svgSource(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Renders the README roughly as GitHub shows it, in GitHub's light or dark theme. */
export function ReadmePreview({
  document,
  layout = "linked",
  scheme = "light",
}: {
  document: ReadmeDocument;
  layout?: ReadmeLayout;
  scheme?: "light" | "dark";
}) {
  const dark = scheme === "dark";
  const line = dark ? "border-[#3d444d]" : "border-[#d1d9e0]";
  const cards = layout === "linked" ? getRepositoryCards(document, scheme) : [];

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border",
        line,
        dark ? "bg-[#0d1117] text-[#f0f6fc]" : "bg-white text-[#1f2328]",
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2 border-b px-4 py-2.5 text-xs font-semibold",
          line,
          dark ? "bg-[#151b23]" : "bg-[#f6f8fa]",
        )}
      >
        <BookOpen aria-hidden="true" className="size-3.5 opacity-70" />
        README.md
      </div>
      <div className="p-4 text-sm leading-6 sm:p-8">
        {layout === "overview" ? (
          <Image
            src={svgSource(renderReadmeSvg(document, scheme))}
            width={README_OVERVIEW_WIDTH}
            height={readmeSvgHeight(document)}
            unoptimized
            alt={document.heading}
            className="h-auto w-full"
          />
        ) : (
          <>
            <h2
              className={cn(
                "border-b pb-2 text-2xl leading-tight font-semibold break-words",
                line,
              )}
            >
              {document.heading}
            </h2>
            <p className="mt-4 text-xs opacity-75">
              Selected public contributions only · Source snapshot (UTC):{" "}
              {document.fetchedAt.slice(0, 10)}
            </p>
            {cards.map((card) => (
              <a
                key={card.key}
                href={card.targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${card.name}에 올린 PR 목록 열기`}
                className="mt-4 block rounded-xl transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0969da]"
              >
                <Image
                  src={svgSource(card.svg)}
                  width={README_CARD_WIDTH}
                  height={card.height}
                  unoptimized
                  alt={card.alt}
                  className="h-auto w-full"
                />
              </a>
            ))}
            <details className="mt-4">
              <summary className="cursor-pointer">
                Original contributions and full descriptions
              </summary>
              {document.groups.map((group) => (
                <div key={group.repository} className="mt-3">
                  <h3 className="font-semibold">{group.name}</h3>
                  <ul className="mt-1 list-disc space-y-1 pl-6">
                    {[...group.prs, ...group.issues].map((item) => (
                      <li key={item.id}>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={dark ? "text-[#4493f8]" : "text-[#0969da]"}
                        >
                          {item.kind === "pr" ? "PR" : "Related Issue"} #
                          {item.number} · {item.title}
                        </a>{" "}
                        · {contributionStatus(item)}
                        {item.description && (
                          <span className="block opacity-80">
                            {item.description}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </details>
            <p className="mt-4 text-xs opacity-75">
              Cards update daily with GitHub Actions.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
