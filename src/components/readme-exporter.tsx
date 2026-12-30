"use client";

import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Moon,
  Plus,
  RotateCw,
  Search,
  Sun,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { AccordionTrigger, useAccordion } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import {
  ContributionStatus,
  Octicon,
  StatusIcon,
} from "@/components/contribution-status";
import { ReadmePreview } from "@/components/readme-preview";
import { CopyCodeBlock } from "@/components/copy-code-block";
import {
  ApiRequestError,
  requestApi,
  useApiResource,
  type ResourceSpec,
} from "@/lib/client/api-resource";
import type { ContributionItem } from "@/lib/github/contributions";
import {
  createReadmeDocument,
  omitDefaultTitles,
  parseContributionId,
  parsePublicIssueUrl,
  pruneIssueSelections,
  PORTFOLIO_DEFAULT_HEADING,
  PORTFOLIO_DESCRIPTION_LIMIT,
  PORTFOLIO_ISSUE_LIMIT,
  PORTFOLIO_SELECTION_LIMIT,
  PORTFOLIO_TITLE_LIMIT,
  repositoryName,
  selectionFor,
  type PortfolioData,
  type PortfolioSelection,
} from "@/lib/github/portfolio";
import {
  renderCardMarkdown,
  type ReadmeLayout,
} from "@/lib/github/readme-renderer";
import { cn } from "@/lib/utils";

const inputStyle =
  "h-10 w-full rounded-lg border bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring";
const inlineInput =
  "w-full rounded-md border border-transparent bg-transparent px-2 py-1 -mx-2 outline-none transition-colors placeholder:text-muted-foreground hover:border-border focus-visible:border-ring focus-visible:bg-background";

type PortfolioResource = { portfolio: PortfolioData; siteUrl: string };

const PORTFOLIO: ResourceSpec<PortfolioResource> = {
  timeoutMs: 25_000,
  fallback: "README 자료를 불러오지 못했어요. 잠시 후 다시 시도해주세요.",
  select: (payload) =>
    payload && typeof payload === "object" && "portfolio" in payload
      ? {
          portfolio: payload.portfolio as PortfolioData,
          siteUrl:
            "siteUrl" in payload && typeof payload.siteUrl === "string"
              ? payload.siteUrl
              : "",
        }
      : undefined,
};

const ISSUE: ResourceSpec<ContributionItem> = {
  timeoutMs: 15_000,
  fallback: "Issue를 불러오지 못했어요. 잠시 후 다시 시도해주세요.",
  select: (payload) =>
    payload && typeof payload === "object" && "issue" in payload
      ? (payload.issue as ContributionItem)
      : undefined,
};

const STEPS = [
  { id: "select", label: "기여 선택" },
  { id: "edit", label: "내용 편집" },
  { id: "preview", label: "미리보기" },
  { id: "copy", label: "Markdown 복사" },
] as const;
type StepId = (typeof STEPS)[number]["id"];

export function ReadmeExporter({ username }: { username: string }) {
  const [attempt, setAttempt] = useState(0);
  const resource = useApiResource(
    `/api/github/users/${encodeURIComponent(username)}/portfolio`,
    attempt,
    PORTFOLIO,
  );

  if (resource.data)
    return (
      <PortfolioEditor
        data={resource.data.portfolio}
        siteUrl={resource.data.siteUrl}
      />
    );
  if (resource.error)
    return (
      <div
        role="alert"
        className="flex flex-col items-center rounded-xl border bg-card px-6 py-14 text-center"
      >
        <TriangleAlert aria-hidden="true" className="size-5 text-destructive" />
        <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
          {resource.error.message}
        </p>
        <Button
          type="button"
          variant="outline"
          className="mt-5"
          onClick={() => setAttempt((value) => value + 1)}
        >
          <RotateCw aria-hidden="true" className="size-4" />
          다시 시도
        </Button>
      </div>
    );
  return (
    <p
      role="status"
      className="flex items-center justify-center gap-2 rounded-xl border bg-card px-6 py-14 text-sm text-muted-foreground"
    >
      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      README에 넣을 공개 기여를 불러오고 있어요.
    </p>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: typeof Sun }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg border bg-card p-1"
    >
      {options.map(({ value: option, label: text, icon: Icon }) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-white/10 aria-pressed:font-medium aria-pressed:text-foreground"
        >
          {Icon && <Icon aria-hidden="true" className="size-3.5" />}
          {text}
        </button>
      ))}
    </div>
  );
}

function StepHeading({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{body}</p>
    </div>
  );
}

function PortfolioEditor({
  data,
  siteUrl,
}: {
  data: PortfolioData;
  siteUrl: string;
}) {
  const prefix = useId();
  const top = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<StepId>("select");
  const [selections, setSelections] = useState<PortfolioSelection[]>([]);
  const [extraIssues, setExtraIssues] = useState<ContributionItem[]>([]);
  const [heading, setHeading] = useState(PORTFOLIO_DEFAULT_HEADING);
  const [search, setSearch] = useState("");
  const candidateGroups = useAccordion();
  const editGroups = useAccordion();
  const [mergedOnly, setMergedOnly] = useState(() =>
    data.prs.items.some((item) => item.merged === true),
  );
  const [layout, setLayout] = useState<ReadmeLayout>("overview");
  const [scheme, setScheme] = useState<"light" | "dark">("dark");
  const source = {
    ...data,
    issues: {
      ...data.issues,
      items: [
        ...data.issues.items,
        ...extraIssues.filter(
          (item) =>
            !data.issues.items.some((original) => original.id === item.id),
        ),
      ],
    },
  };
  const selectedPrs = selections.filter(
    (item) => parseContributionId(item.id).kind === "pr",
  ).length;
  const selectedIssues = selections.length - selectedPrs;
  const readme = selectedPrs
    ? createReadmeDocument(source, selections, heading)
    : null;
  const candidates = data.prs.items.filter(
    (item) =>
      (!mergedOnly || item.merged === true) &&
      `${repositoryName(item.repository)} ${item.title} #${item.number}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const repositories = [
    ...new Set(candidates.map((item) => item.repository.toLowerCase())),
  ];
  let code = "";
  let codeError = "";
  if (readme) {
    try {
      code = renderCardMarkdown(
        readme,
        omitDefaultTitles(selections, [
          ...source.prs.items,
          ...source.issues.items,
        ]),
        siteUrl,
        layout,
      );
    } catch (error) {
      codeError =
        error instanceof Error ? error.message : "Markdown을 만들지 못했어요.";
    }
  }
  const stepIndex = STEPS.findIndex((item) => item.id === step);

  function goTo(next: StepId) {
    setStep(next);
    if (top.current && top.current.getBoundingClientRect().top < 64)
      top.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function update(next: PortfolioSelection[]) {
    setSelections(pruneIssueSelections(next));
  }
  function toggle(item: ContributionItem) {
    const existing = selections.some((selected) => selected.id === item.id);
    if (existing)
      update(selections.filter((selected) => selected.id !== item.id));
    else if (
      item.kind === "pr"
        ? selectedPrs < PORTFOLIO_SELECTION_LIMIT
        : selectedIssues < PORTFOLIO_ISSUE_LIMIT
    )
      update([...selections, selectionFor(item)]);
  }
  function edit(id: string, field: "title" | "description", value: string) {
    update(
      selections.map((item) =>
        item.id === id ? { ...item, [field]: value } : item,
      ),
    );
  }
  function moveEntry(id: string, offset: number) {
    const target = parseContributionId(id);
    const related = selections.filter((item) => {
      const parsed = parseContributionId(item.id);
      return (
        parsed.repository === target.repository && parsed.kind === target.kind
      );
    });
    const index = related.findIndex((item) => item.id === id);
    const next = [...selections];
    const a = next.findIndex((item) => item.id === id);
    const b = next.findIndex((item) => item.id === related[index + offset].id);
    [next[a], next[b]] = [next[b], next[a]];
    update(next);
  }
  function moveGroup(index: number, offset: number) {
    const groups = [...readme!.groups];
    [groups[index], groups[index + offset]] = [
      groups[index + offset],
      groups[index],
    ];
    update(
      groups.flatMap((group) =>
        selections.filter(
          (item) =>
            parseContributionId(item.id).repository ===
            group.repository.toLowerCase(),
        ),
      ),
    );
  }
  function addIssue(issue: ContributionItem) {
    setExtraIssues((previous) => [
      ...previous.filter((item) => item.id !== issue.id),
      issue,
    ]);
    setSelections((previous) => {
      const hasRepository = previous.some((item) => {
        const parsed = parseContributionId(item.id);
        return (
          parsed.kind === "pr" &&
          parsed.repository === issue.repository.toLowerCase()
        );
      });
      const count = previous.filter(
        (item) => parseContributionId(item.id).kind === "issue",
      ).length;
      return hasRepository &&
        count < PORTFOLIO_ISSUE_LIMIT &&
        !previous.some((item) => item.id === issue.id)
        ? [...previous, selectionFor(issue)]
        : previous;
    });
  }

  if (data.prs.items.length === 0)
    return (
      <p
        role="status"
        className="rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center text-sm leading-6 text-muted-foreground"
      >
        수집된 외부 PR이 없어 아직 README를 만들 수 없어요.
      </p>
    );

  return (
    <div ref={top} className="min-w-0 scroll-mt-32 space-y-6">
      <nav aria-label="README 만들기 단계">
        <ol className="scrollbar-thin flex items-center gap-1 overflow-x-auto pb-1">
          {STEPS.map(({ id, label }, index) => {
            const current = step === id;
            const done = index < stepIndex;
            return (
              <li key={id} className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-current={current ? "step" : undefined}
                  disabled={index > 0 && !readme}
                  onClick={() => goTo(id)}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full py-1.5 pr-3.5 pl-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40",
                    current
                      ? "bg-secondary font-medium text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full border text-xs tabular-nums",
                      current &&
                        "border-foreground bg-foreground text-background",
                      done && "border-merged/60 bg-merged/15 text-merged",
                    )}
                  >
                    {done ? (
                      <Check aria-hidden="true" className="size-3.5" />
                    ) : (
                      index + 1
                    )}
                  </span>
                  {label}
                </button>
                {index < STEPS.length - 1 && (
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 text-muted-foreground/50"
                  />
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      {step === "select" && (
        <section aria-label="대표 PR 선택" className="space-y-4">
          <StepHeading
            title="README에 보여줄 PR을 골라요"
            body={`수집한 최신 PR ${data.prs.items.length}건 중 최대 ${PORTFOLIO_SELECTION_LIMIT}개를 고를 수 있어요. 카드는 저장소별로 묶이고, 숫자는 선택한 기여만 집계해요.${data.prs.coverage.status === "partial" ? " 전체 활동 중 일부만 수집됐어요." : ""}`}
          />
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="flex flex-col gap-3 border-b p-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <label htmlFor={`${prefix}-search`} className="sr-only">
                  포트폴리오 PR 검색
                </label>
                <input
                  id={`${prefix}-search`}
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    // A match must not stay hidden in a folded repository.
                    candidateGroups.openAll();
                  }}
                  placeholder="저장소 이름·PR 제목으로 검색"
                  className={cn(inputStyle, "pl-9")}
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-muted-foreground select-none">
                <input
                  type="checkbox"
                  role="switch"
                  checked={mergedOnly}
                  onChange={(event) => setMergedOnly(event.target.checked)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className="relative h-5 w-9 rounded-full bg-secondary transition-colors peer-checked:bg-merged peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-foreground after:transition-transform peer-checked:after:translate-x-4"
                />
                병합된 PR만
              </label>
            </div>
            <p
              role="status"
              className="flex justify-between border-b bg-secondary/30 px-4 py-2 text-xs text-muted-foreground tabular-nums"
            >
              <span>
                PR {selectedPrs} / {PORTFOLIO_SELECTION_LIMIT} 선택
              </span>
              <span>
                관련 Issue {selectedIssues} / {PORTFOLIO_ISSUE_LIMIT}
              </span>
            </p>
            <div className="scrollbar-thin max-h-[30rem] overflow-y-auto">
              {repositories.length === 0 && (
                <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                  현재 조건의 PR이 없어요. 검색어나 병합 필터를 바꿔보세요.
                </p>
              )}
              {repositories.map((repository) => {
                const items = candidates.filter(
                  (item) => item.repository.toLowerCase() === repository,
                );
                const selectedCount = items.filter((item) =>
                  selections.some((selected) => selected.id === item.id),
                ).length;
                const open = candidateGroups.isOpen(repository);
                return (
                  <div
                    key={repository}
                    role="group"
                    aria-labelledby={`${prefix}-${repository}`}
                  >
                    <AccordionTrigger
                      open={open}
                      controls={`${prefix}-${repository}-prs`}
                      onClick={() => candidateGroups.toggle(repository)}
                      className="sticky top-0 z-10 border-b bg-card/95 px-4 py-2 text-xs font-semibold text-muted-foreground backdrop-blur"
                    >
                      <Octicon name="repo" className="size-3.5" />
                      <span
                        id={`${prefix}-${repository}`}
                        className="min-w-0 truncate"
                      >
                        {repositoryName(repository)}
                      </span>
                      <span className="shrink-0 font-normal tabular-nums">
                        PR {items.length}
                        {selectedCount > 0 && ` · ${selectedCount}개 선택`}
                      </span>
                    </AccordionTrigger>
                    <ul
                      id={`${prefix}-${repository}-prs`}
                      hidden={!open}
                      className="divide-y border-b last:border-b-0"
                    >
                      {items.map((item) => {
                        const checked = selections.some(
                          (selected) => selected.id === item.id,
                        );
                        return (
                          <li key={item.id}>
                            <label className="flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors hover:bg-secondary/40 has-checked:bg-merged/[0.06] has-disabled:cursor-not-allowed has-disabled:opacity-50">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={
                                  !checked &&
                                  selectedPrs >= PORTFOLIO_SELECTION_LIMIT
                                }
                                onChange={() => toggle(item)}
                                aria-label={`${repositoryName(item.repository)} PR #${item.number} 선택`}
                                className="mt-1 size-4 shrink-0 accent-merged"
                              />
                              <StatusIcon item={item} className="mt-1" />
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm leading-6 break-words">
                                  {item.title}
                                </span>
                                <span className="text-xs text-muted-foreground tabular-nums">
                                  #{item.number} ·{" "}
                                  {item.createdAt
                                    .slice(0, 10)
                                    .replaceAll("-", ".")}
                                </span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {step === "edit" && readme && (
        <section aria-label="저장소별 기여 편집" className="space-y-4">
          <StepHeading
            title="카드에 표시할 내용을 다듬어요"
            body="제목을 바꾸거나 한 줄 설명을 붙일 수 있어요. 화살표로 순서를 바꾸고, 저장소마다 관련 Issue를 함께 보여줄 수 있어요."
          />
          <label
            htmlFor={`${prefix}-heading`}
            className="block space-y-2 text-sm font-medium"
          >
            <span>
              포트폴리오 제목{" "}
              <span className="font-normal text-muted-foreground">
                · 전체 이미지 한 장에 표시돼요
              </span>
            </span>
            <input
              id={`${prefix}-heading`}
              value={heading}
              maxLength={48}
              onChange={(event) => setHeading(event.target.value)}
              className={inputStyle}
            />
          </label>
          {readme.groups.map((group, groupIndex) => (
            <section
              key={group.repository}
              aria-label={`${group.name} 기여 편집`}
              className="overflow-hidden rounded-xl border bg-card"
            >
              <header className="flex items-center gap-3 px-4 py-3">
                <span className="flex size-8 items-center justify-center rounded-lg border bg-secondary">
                  <Octicon
                    name="repo"
                    className="size-3.5 text-muted-foreground"
                  />
                </span>
                <a
                  href={group.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-w-0 truncate text-sm font-semibold underline-offset-4 hover:underline"
                >
                  {group.repository}
                </a>
                <div className="ml-auto flex shrink-0 gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={`${groupIndex + 1}번째 저장소 위로 이동`}
                    disabled={groupIndex === 0}
                    onClick={() => moveGroup(groupIndex, -1)}
                  >
                    <ArrowUp aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={`${groupIndex + 1}번째 저장소 아래로 이동`}
                    disabled={groupIndex === readme.groups.length - 1}
                    onClick={() => moveGroup(groupIndex, 1)}
                  >
                    <ArrowDown aria-hidden="true" className="size-4" />
                  </Button>
                  <AccordionTrigger
                    open={editGroups.isOpen(group.repository)}
                    controls={`${prefix}-${group.repository}-edit`}
                    aria-label={`${group.name} 내용`}
                    onClick={() => editGroups.toggle(group.repository)}
                    className="size-8 justify-center rounded-md text-muted-foreground hover:bg-secondary [&>svg]:ml-0"
                  />
                </div>
              </header>
              <div
                id={`${prefix}-${group.repository}-edit`}
                hidden={!editGroups.isOpen(group.repository)}
                className="border-t"
              >
                <ul className="divide-y">
                  {[group.prs, group.issues].flatMap((items) =>
                    items.map((entry, entryIndex) => {
                      const selection = selections.find(
                        (item) => item.id === entry.id,
                      )!;
                      const label = `${entry.kind === "pr" ? "PR" : "Issue"} #${entry.number}`;
                      return (
                        <li key={entry.id} className="flex gap-3 px-4 py-3">
                          <StatusIcon item={entry} className="mt-1.5" />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                              <a
                                href={entry.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 underline-offset-4 hover:text-foreground hover:underline"
                              >
                                {entry.kind === "issue" && "관련 "}
                                {label}
                                <ArrowUpRight
                                  aria-hidden="true"
                                  className="size-3"
                                />
                              </a>
                              <ContributionStatus item={entry} />
                            </div>
                            <input
                              aria-label={`${label} 표시 제목`}
                              value={selection.title}
                              maxLength={PORTFOLIO_TITLE_LIMIT}
                              onChange={(event) =>
                                edit(entry.id, "title", event.target.value)
                              }
                              className={cn(inlineInput, "text-sm font-medium")}
                            />
                            <input
                              aria-label={`${label} 기여 설명 (선택)`}
                              value={selection.description}
                              maxLength={PORTFOLIO_DESCRIPTION_LIMIT}
                              onChange={(event) =>
                                edit(
                                  entry.id,
                                  "description",
                                  event.target.value,
                                )
                              }
                              placeholder="+ 한 줄 설명 추가 (선택)"
                              className={cn(
                                inlineInput,
                                "text-sm text-muted-foreground",
                              )}
                            />
                          </div>
                          <div className="flex shrink-0 items-start gap-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              aria-label={`${label} 위로 이동`}
                              disabled={entryIndex === 0}
                              onClick={() => moveEntry(entry.id, -1)}
                            >
                              <ArrowUp aria-hidden="true" className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              aria-label={`${label} 아래로 이동`}
                              disabled={entryIndex === items.length - 1}
                              onClick={() => moveEntry(entry.id, 1)}
                            >
                              <ArrowDown
                                aria-hidden="true"
                                className="size-4"
                              />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              aria-label={`${label} 선택 해제`}
                              onClick={() =>
                                update(
                                  selections.filter(
                                    (item) => item.id !== entry.id,
                                  ),
                                )
                              }
                            >
                              <X aria-hidden="true" className="size-4" />
                            </Button>
                          </div>
                        </li>
                      );
                    }),
                  )}
                </ul>
                <RepositoryIssues
                  username={data.username}
                  repository={group.repository}
                  issues={source.issues.items.filter(
                    (item) =>
                      item.repository.toLowerCase() ===
                      group.repository.toLowerCase(),
                  )}
                  selected={selections.map((item) => item.id)}
                  full={selectedIssues >= PORTFOLIO_ISSUE_LIMIT}
                  unavailable={data.issues.coverage.status === "unavailable"}
                  onToggle={toggle}
                  onAdd={addIssue}
                />
              </div>
            </section>
          ))}
        </section>
      )}

      {step === "preview" && readme && (
        <section aria-label="README 카드 미리보기" className="space-y-4">
          <StepHeading
            title="GitHub에서 보일 모습을 확인해요"
            body="카드는 방문자의 GitHub 테마(라이트·다크)에 맞춰 색이 바뀌어요. 병합된 PR은 보라색, 열린 PR·Issue는 초록색으로 표시돼요."
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              label="README 이미지 삽입 방식"
              value={layout}
              onChange={setLayout}
              options={[
                { value: "overview", label: "전체 이미지 한 장" },
                { value: "linked", label: "저장소별 카드" },
              ]}
            />
            <Segmented
              label="미리보기 테마"
              value={scheme}
              onChange={setScheme}
              options={[
                { value: "light", label: "Light", icon: Sun },
                { value: "dark", label: "Dark", icon: Moon },
              ]}
            />
          </div>
          <ReadmePreview document={readme} layout={layout} scheme={scheme} />
          <p className="text-xs leading-5 text-muted-foreground">
            {layout === "linked"
              ? "같은 저장소의 PR·Issue는 카드 한 장으로 묶여요. 카드를 누르면 그 저장소에 올린 내 PR 목록이 열려요."
              : "포트폴리오 전체를 이미지 한 장으로 넣어요. 저장소별로 눌러서 이동하려면 '저장소별 카드'를 선택하세요."}
          </p>
        </section>
      )}

      {step === "copy" && readme && (
        <section aria-label="Markdown 복사" className="space-y-4">
          <StepHeading
            title={
              codeError
                ? "아직 Markdown을 만들 수 없어요"
                : "복사해서 README에 붙여 넣으면 끝이에요"
            }
            body={
              codeError
                ? "아래 안내를 확인하면 다시 만들 수 있어요."
                : layout === "linked"
                  ? "저장소마다 한 줄이에요. 원하는 줄만 골라 넣어도 돼요."
                  : "이 한 줄이면 전체 카드가 표시돼요."
            }
          />
          {codeError ? (
            <p
              role="alert"
              className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm leading-6"
            >
              {codeError}
            </p>
          ) : (
            <>
              <CopyCodeBlock
                id={`${prefix}-code`}
                label="README Markdown 코드"
                filename="README.md"
                buttonLabel="Markdown 복사"
                value={code}
                rows={layout === "overview" ? 5 : 9}
              />
              <ul className="list-disc space-y-1 pl-5 text-xs leading-5 text-muted-foreground">
                <li>
                  프로필에 표시하려면{" "}
                  <a
                    href={`https://github.com/${data.username}/${data.username}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-foreground underline underline-offset-4"
                  >
                    {data.username}/{data.username}
                  </a>{" "}
                  저장소의 README.md에 붙여 넣으세요. 코드 블록으로 감싸지
                  않아야 카드가 보여요.
                </li>
                <li>
                  PR 병합과 Issue 상태는 자동으로 반영돼요. GitHub 이미지 캐시
                  때문에 몇 분 걸릴 수 있어요.
                </li>
                <li>
                  표시할 기여나 제목·설명을 바꾸면 Markdown을 다시 복사해
                  교체하세요.
                </li>
              </ul>
            </>
          )}
        </section>
      )}

      <div className="flex items-center justify-between border-t pt-5">
        <Button
          type="button"
          variant="ghost"
          disabled={stepIndex === 0}
          onClick={() => goTo(STEPS[stepIndex - 1].id)}
          className={cn(stepIndex === 0 && "invisible")}
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          이전
        </Button>
        {stepIndex < STEPS.length - 1 ? (
          <Button
            type="button"
            disabled={!readme}
            onClick={() => goTo(STEPS[stepIndex + 1].id)}
          >
            {readme
              ? `다음: ${STEPS[stepIndex + 1].label}`
              : "PR을 하나 이상 선택해주세요"}
            {readme && <ArrowRight aria-hidden="true" className="size-4" />}
          </Button>
        ) : (
          !codeError && (
            <span className="text-xs text-muted-foreground">
              붙여 넣은 뒤 GitHub에서 카드를 확인하세요.
            </span>
          )
        )}
      </div>
    </div>
  );
}

function RepositoryIssues({
  username,
  repository,
  issues,
  selected,
  full,
  unavailable,
  onToggle,
  onAdd,
}: {
  username: string;
  repository: string;
  issues: ContributionItem[];
  selected: string[];
  full: boolean;
  unavailable: boolean;
  onToggle: (issue: ContributionItem) => void;
  onAdd: (issue: ContributionItem) => void;
}) {
  const id = useId();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const selectedCount = issues.filter((issue) =>
    selected.includes(issue.id),
  ).length;

  async function add() {
    let parsed;
    try {
      parsed = parsePublicIssueUrl(url);
      if (parsed.repository !== repository.toLowerCase()) throw new Error();
    } catch {
      setError("같은 저장소의 공개 Issue URL을 입력해주세요.");
      return;
    }
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        repository: parsed.repository,
        number: String(parsed.number),
      });
      const issue = await requestApi(
        `/api/github/users/${encodeURIComponent(username)}/portfolio/issue?${params}`,
        controller.signal,
        ISSUE,
      );
      onAdd(issue);
      setUrl("");
    } catch (failure) {
      if (controller.signal.aborted) return;
      setError(
        failure instanceof ApiRequestError ? failure.message : ISSUE.fallback,
      );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return (
    <details className="group border-t bg-secondary/20">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm text-muted-foreground select-none hover:text-foreground [&::-webkit-details-marker]:hidden">
        <Plus
          aria-hidden="true"
          className="size-4 transition-transform group-open:rotate-45"
        />
        관련 Issue 함께 보여주기
        {selectedCount > 0 && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-foreground tabular-nums">
            {selectedCount}개 선택
          </span>
        )}
      </summary>
      <div className="space-y-3 px-4 pb-4">
        <p className="text-xs leading-5 text-muted-foreground">
          같은 저장소의 내 Issue를 고르거나, 다른 사람이 작성한 공개 Issue를
          URL로 추가할 수 있어요.
          {unavailable && " 내 Issue 목록은 조회하지 못했어요."}
        </p>
        {issues.length > 0 && (
          <ul className="divide-y overflow-hidden rounded-lg border bg-card">
            {issues.map((issue) => (
              <li key={issue.id}>
                <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-secondary/40 has-disabled:cursor-not-allowed has-disabled:opacity-50">
                  <input
                    type="checkbox"
                    checked={selected.includes(issue.id)}
                    disabled={!selected.includes(issue.id) && full}
                    onChange={() => onToggle(issue)}
                    aria-label={`${repositoryName(repository)} Issue #${issue.number} 선택`}
                    className="mt-1 size-4 shrink-0 accent-merged"
                  />
                  <StatusIcon item={issue} className="mt-1" />
                  <span className="min-w-0 text-sm leading-6 break-words">
                    {issue.title}
                    <span className="ml-1.5 text-xs text-muted-foreground">
                      #{issue.number}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor={id} className="sr-only">
            공개 Issue URL
          </label>
          <input
            id={id}
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://github.com/…/issues/123"
            className={cn(inputStyle, "min-w-0 flex-1")}
          />
          <Button
            type="button"
            variant="outline"
            disabled={loading || full || !url.trim()}
            onClick={() => void add()}
          >
            {loading ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            ) : (
              <Plus aria-hidden="true" className="size-4" />
            )}
            {loading ? "조회 중" : "Issue 추가"}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
