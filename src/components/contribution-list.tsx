import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Info,
  LoaderCircle,
  RotateCw,
  TriangleAlert,
  X,
} from "lucide-react";
import { AccordionTrigger, useAccordion } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { StatusIcon } from "@/components/contribution-status";
import { formatCount } from "@/components/dashboard-sidebar";
import type {
  ContributionCoverage,
  ContributionFilter,
  ContributionItem,
  ContributionQuery,
  ContributionsData,
} from "@/lib/github/contributions";
import { contributionStatus } from "@/lib/github/readme-renderer";
import { cn } from "@/lib/utils";

const FILTERS: { value: ContributionFilter; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "pr", label: "PR" },
  { value: "merged", label: "Merged" },
  { value: "issue", label: "Issue" },
];

function monthLabel(iso: string) {
  return `${iso.slice(0, 4)}년 ${Number(iso.slice(5, 7))}월`;
}

function groupByMonth(items: ContributionItem[]) {
  const groups: { month: string; items: ContributionItem[] }[] = [];
  for (const item of items) {
    const month = monthLabel(item.createdAt);
    const last = groups.at(-1);
    if (last?.month === month) last.items.push(item);
    else groups.push({ month, items: [item] });
  }
  return groups;
}

function Coverage({
  label,
  coverage,
}: {
  label: string;
  coverage: ContributionCoverage;
}) {
  if (coverage.status === "unavailable") {
    const retry = coverage.error?.retryAfterSeconds;
    return (
      <li>
        {label}: {coverage.error?.message ?? "조회하지 못했어요."}
        {retry ? ` 약 ${Math.ceil(retry / 60)}분 후 다시 시도해주세요.` : ""}
      </li>
    );
  }
  return (
    <li>
      {label}: 검색 결과 {formatCount(coverage.matchedCount)}건 중{" "}
      {formatCount(coverage.collectedCount)}건 수집
      {coverage.status === "partial" && " · 일부 범위"}
      {coverage.incompleteResults &&
        " · GitHub 검색 결과가 불완전하거나 수집 중 변경됐어요."}
      {coverage.omittedCount > 0 &&
        ` · 중복 또는 검증되지 않은 항목 ${formatCount(coverage.omittedCount)}건 제외`}
      {coverage.fetchedAt && (
        <>
          {" "}
          · 조회{" "}
          <time dateTime={coverage.fetchedAt}>
            {new Date(coverage.fetchedAt).toLocaleString("ko-KR")}
          </time>
        </>
      )}
    </li>
  );
}

function ListSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="divide-y overflow-hidden rounded-xl border bg-card"
    >
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex gap-3 px-4 py-4">
          <span className="size-4 animate-pulse rounded-full bg-secondary" />
          <div className="flex-1 space-y-2">
            <span className="block h-4 w-3/4 animate-pulse rounded bg-secondary" />
            <span className="block h-3 w-1/3 animate-pulse rounded bg-secondary" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ContributionList({
  data,
  loading,
  error,
  query,
  onQueryChange,
  onRetry,
}: {
  data: ContributionsData | null;
  loading: boolean;
  error: string | null;
  query: ContributionQuery;
  onQueryChange: (next: Partial<ContributionQuery>) => void;
  onRetry: () => void;
}) {
  const months = useAccordion();
  const project = query.repository
    ? data?.projects.find(
        (item) => item.repository.toLowerCase() === query.repository,
      )
    : null;
  const counts = project ?? data?.summary ?? null;
  const countFor = (filter: ContributionFilter) => {
    if (!counts) return null;
    if (filter === "pr") return counts.prs;
    if (filter === "merged") return counts.mergedPrs;
    if (filter === "issue") return counts.issues;
    return counts.prs === null || counts.issues === null
      ? null
      : counts.prs + counts.issues;
  };
  const missing =
    data &&
    (data.coverage.prs.status === "unavailable" ||
      data.coverage.issues.status === "unavailable");
  const pagination = data?.pagination;
  const first = pagination
    ? (pagination.page - 1) * pagination.pageSize + 1
    : 0;
  const last = pagination
    ? Math.min(pagination.page * pagination.pageSize, pagination.totalItems)
    : 0;

  return (
    <div className="space-y-4" aria-busy={loading}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="기여 유형"
          className="inline-flex w-fit rounded-lg border bg-card p-1"
        >
          {FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={query.kind === value}
              onClick={() => onQueryChange({ kind: value, page: 1 })}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-white/10 aria-pressed:font-medium aria-pressed:text-foreground"
            >
              {label}
              {counts && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatCount(countFor(value))}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {loading && data && (
            <LoaderCircle
              aria-label="불러오는 중"
              className="size-4 animate-spin text-muted-foreground"
            />
          )}
          <label className="sr-only" htmlFor="repository-filter">
            저장소 필터
          </label>
          <select
            id="repository-filter"
            value={query.repository ?? ""}
            disabled={!data}
            onChange={(event) =>
              onQueryChange({ repository: event.target.value || null, page: 1 })
            }
            className="h-9 max-w-64 min-w-0 rounded-lg border bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="">모든 저장소</option>
            {data?.projects.map((item) => (
              <option
                key={item.repository}
                value={item.repository.toLowerCase()}
              >
                {item.repository}
              </option>
            ))}
          </select>
        </div>
      </div>

      {project && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">필터</span>
          <button
            type="button"
            onClick={() => onQueryChange({ repository: null, page: 1 })}
            className="inline-flex items-center gap-1.5 rounded-full border bg-secondary px-3 py-1 text-xs font-medium hover:bg-secondary/70 focus-visible:outline-2 focus-visible:outline-ring"
            aria-label={`${project.repository} 필터 해제`}
          >
            {project.repository}
            <X aria-hidden="true" className="size-3" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="flex items-start gap-2">
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            {error}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RotateCw aria-hidden="true" className="size-3.5" />
            다시 시도
          </Button>
        </div>
      )}

      {missing && !loading && !error && (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-start gap-2">
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            일부 기여를 조회하지 못했어요. 아래 수집 범위 안내를 확인해주세요.
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RotateCw aria-hidden="true" className="size-3.5" />
            누락된 항목 다시 조회
          </Button>
        </div>
      )}

      {!data ? (
        !error && <ListSkeleton />
      ) : data.items.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card/50 px-6 py-12 text-center text-sm leading-6 text-muted-foreground">
          현재 조건에서 수집된 기여가 없어요.
        </p>
      ) : (
        <div
          className={cn(
            "overflow-hidden rounded-xl border bg-card transition-opacity",
            loading && "opacity-60",
          )}
        >
          {groupByMonth(data.items).map(({ month, items }, index) => (
            <section
              key={month}
              aria-label={month}
              className={cn(index > 0 && "border-t")}
            >
              <h3 className="bg-secondary/40 text-xs font-medium text-muted-foreground">
                <AccordionTrigger
                  open={months.isOpen(month)}
                  controls={`month-${index}`}
                  onClick={() => months.toggle(month)}
                  className="px-4 py-2"
                >
                  {month}
                </AccordionTrigger>
              </h3>
              <ul
                id={`month-${index}`}
                hidden={!months.isOpen(month)}
                className="divide-y border-t"
              >
                {items.map((item) => (
                  <li key={item.id}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-secondary/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                    >
                      <StatusIcon item={item} className="mt-0.5" />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-sm leading-6 font-medium break-words sm:line-clamp-1">
                          {item.title}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                          <span className="max-w-full truncate">
                            {item.repository}
                          </span>
                          <span className="tabular-nums">#{item.number}</span>
                          <span aria-hidden="true">·</span>
                          <span>{contributionStatus(item)}</span>
                          {item.mergedAt && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                <time dateTime={item.mergedAt}>
                                  {item.mergedAt.slice(5, 10).replace("-", ".")}
                                </time>{" "}
                                병합
                              </span>
                            </>
                          )}
                        </span>
                      </span>
                      <time
                        dateTime={item.createdAt}
                        className="mt-0.5 shrink-0 text-xs text-muted-foreground tabular-nums"
                      >
                        {item.createdAt.slice(5, 10).replace("-", ".")}
                      </time>
                      <ArrowUpRight
                        aria-label="새 탭에서 열기"
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {pagination && pagination.totalItems > 0 && (
        <nav
          aria-label="기여 목록 페이지"
          className="flex items-center justify-between gap-3 text-sm text-muted-foreground"
        >
          <span className="tabular-nums">
            {formatCount(pagination.totalItems)}건 중 {first}–{last}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="이전 페이지"
              disabled={query.page <= 1 || loading}
              onClick={() => onQueryChange({ page: query.page - 1 })}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Button>
            <span className="min-w-12 text-center tabular-nums">
              {pagination.page} / {pagination.totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="다음 페이지"
              disabled={query.page >= pagination.totalPages || loading}
              onClick={() => onQueryChange({ page: query.page + 1 })}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </nav>
      )}

      {data && (
        <details className="group rounded-xl border bg-card/50 text-sm text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 select-none hover:text-foreground [&::-webkit-details-marker]:hidden">
            <Info aria-hidden="true" className="size-4" />
            수집 범위 안내
            <ChevronRight
              aria-hidden="true"
              className="ml-auto size-4 transition-transform group-open:rotate-90"
            />
          </summary>
          <div className="space-y-3 border-t px-4 py-4 text-xs leading-6">
            <ul className="space-y-1">
              <Coverage label="PR" coverage={data.coverage.prs} />
              <Coverage label="Issue" coverage={data.coverage.issues} />
            </ul>
            {data.unknownMergedCount > 0 && (
              <p>
                PR {formatCount(data.unknownMergedCount)}건의 병합 여부를
                확인하지 못해 관련 Merged PR 합계를 표시하지 않았어요.
              </p>
            )}
            <p>
              PR·Issue는 각각 최신 200건까지 수집하고 5분간 재사용해요. Merged
              PR은 PR에 포함돼요. GitHub 검색 색인이나 삭제된 이력 때문에 실제
              활동과 차이가 있을 수 있어요. —는 확인할 수 없는 값이에요. 소속
              조직의 저장소도 포함될 수 있고, 비공개 활동과 Review는 포함하지
              않아요.
            </p>
          </div>
        </details>
      )}
    </div>
  );
}
