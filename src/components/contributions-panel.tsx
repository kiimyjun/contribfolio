"use client";

import { ExternalLink, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ReadmeExporter } from "@/components/readme-exporter";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  ContributionCoverage,
  ContributionFilter,
  ContributionQuery,
  ContributionsApiResponse,
  ContributionsData,
} from "@/lib/github/contributions";

function count(value: number | null) {
  return value === null ? "—" : value.toLocaleString("ko-KR");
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
      <p>
        {label}: {coverage.error?.message ?? "조회하지 못했어요."}
        {retry ? ` 약 ${Math.ceil(retry / 60)}분 후 다시 시도해주세요.` : ""}
      </p>
    );
  }
  return (
    <p>
      {label}: 검색 결과 {count(coverage.matchedCount)}건 중{" "}
      {count(coverage.collectedCount)}건 수집
      {coverage.status === "partial" && " · 일부 범위"}
      {coverage.incompleteResults &&
        " · GitHub 검색 결과가 불완전하거나 수집 중 변경됐어요."}
      {coverage.omittedCount > 0 &&
        ` · 중복 또는 검증되지 않은 항목 ${count(coverage.omittedCount)}건 제외`}
      {coverage.fetchedAt && (
        <>
          <br />
          조회 시각:{" "}
          <time dateTime={coverage.fetchedAt}>
            {new Date(coverage.fetchedAt).toLocaleString("ko-KR")}
          </time>
        </>
      )}
    </p>
  );
}

export function ContributionsPanel({ username }: { username: string }) {
  const [query, setQuery] = useState<ContributionQuery>({
    page: 1,
    kind: "all",
    repository: null,
  });
  const [data, setData] = useState<ContributionsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort("timeout"), 25_000);
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          page: String(query.page),
          kind: query.kind,
        });
        if (query.repository) params.set("repository", query.repository);
        const response = await fetch(
          `/api/github/users/${encodeURIComponent(username)}/contributions?${params}`,
          { signal: controller.signal, cache: "no-store" },
        );
        const payload: ContributionsApiResponse = await response.json();
        if (controller.signal.aborted) {
          if (controller.signal.reason === "timeout")
            throw new Error("timeout");
          return;
        }
        if ("error" in payload) {
          const retry = payload.error.retryAfterSeconds;
          setError(
            payload.error.message +
              (retry ? ` (재시도까지 약 ${Math.ceil(retry / 60)}분)` : ""),
          );
        } else if (response.ok && "contributions" in payload) {
          setData(payload.contributions);
        } else throw new Error("Invalid contributions response");
      } catch {
        if (
          !controller.signal.aborted ||
          controller.signal.reason === "timeout"
        ) {
          setError("기여 이력을 불러오지 못했어요. 잠시 후 다시 시도해주세요.");
        }
      } finally {
        clearTimeout(timeout);
        if (
          !controller.signal.aborted ||
          controller.signal.reason === "timeout"
        )
          setLoading(false);
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, [username, query, refresh]);

  function filter(next: Partial<ContributionQuery>) {
    setQuery((previous) => ({ ...previous, ...next, page: 1 }));
  }

  return (
    <section
      aria-label={`${username}의 외부 기여`}
      aria-busy={loading}
      className="min-w-0 space-y-6"
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">외부 프로젝트 기여</CardTitle>
          <CardDescription>
            본인 소유가 아닌 공개 저장소에 작성한 PR과 Issue를 모았어요.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {data && (
            <>
              <dl className="grid grid-cols-3 gap-2 rounded-lg bg-secondary/50 p-4">
                {(
                  [
                    ["PR", data.summary.prs],
                    ["Merged PR", data.summary.mergedPrs],
                    ["Issue", data.summary.issues],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd
                      className="mt-2 text-2xl font-semibold"
                      aria-label={`${label} ${value === null ? "확인 불가" : `${value}건`}`}
                    >
                      {count(value)}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="space-y-3 text-sm leading-6 text-muted-foreground">
                <p>
                  수집한 범위의 횟수예요. PR·Issue는 각각 최신 200건까지
                  수집하고 5분간 재사용할 수 있어요. Merged PR은 PR에 포함돼요.
                  GitHub 검색 색인이나 삭제된 이력 때문에 실제 활동과 차이가
                  있을 수 있어요.
                </p>
                <Coverage label="PR" coverage={data.coverage.prs} />
                <Coverage label="Issue" coverage={data.coverage.issues} />
                {data.unknownMergedCount > 0 && (
                  <p>
                    PR {count(data.unknownMergedCount)}건의 병합 여부를 확인하지
                    못해 관련 Merged PR 합계를 표시하지 않았어요.
                  </p>
                )}
                <p>
                  —는 확인할 수 없는 값이에요. 소속 조직의 저장소도 포함될 수
                  있고, 오픈소스 라이선스는 확인하지 않아요. 비공개 활동과
                  Review는 포함하지 않아요.
                </p>
              </div>
            </>
          )}
          {loading && (
            <p
              role="status"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
              공개 기여 이력을 불러오고 있어요.
            </p>
          )}
          {error && (
            <div className="space-y-3">
              <p role="alert" className="text-sm leading-6 text-destructive">
                {error}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setQuery((previous) => ({ ...previous, page: 1 }));
                  setRefresh((value) => value + 1);
                }}
              >
                다시 시도
              </Button>
            </div>
          )}
          {data &&
            !loading &&
            !error &&
            (data.coverage.prs.status === "unavailable" ||
              data.coverage.issues.status === "unavailable") && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setRefresh((value) => value + 1)}
              >
                누락된 항목 다시 조회
              </Button>
            )}
        </CardContent>
      </Card>

      {data && (
        <>
          <ReadmeExporter username={username} />
          <Card>
            <CardHeader>
              <CardTitle>프로젝트별 집계</CardTitle>
              <CardDescription>
                전체 수집 범위를 집계해요. 저장소 이름을 누르면 상세 이력을 볼
                수 있어요.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.projects.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  수집된 외부 프로젝트가 없어요.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <caption className="sr-only">
                      외부 프로젝트별 PR, Merged PR, Issue 횟수
                    </caption>
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th scope="col" className="py-3 pr-4 font-medium">
                          저장소
                        </th>
                        {["PR", "Merged PR", "Issue"].map((label) => (
                          <th
                            scope="col"
                            key={label}
                            className="px-2 py-3 text-right font-medium whitespace-nowrap"
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.projects.map((project) => (
                        <tr
                          key={project.repository}
                          className="border-b last:border-0"
                        >
                          <th
                            scope="row"
                            className="py-3 pr-4 text-left font-medium"
                          >
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() =>
                                filter({
                                  repository: project.repository.toLowerCase(),
                                })
                              }
                              className="cursor-pointer rounded-sm text-left break-all text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                            >
                              {project.repository}
                            </button>
                          </th>
                          <td className="px-2 py-3 text-right tabular-nums">
                            {count(project.prs)}
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums">
                            {count(project.mergedPrs)}
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums">
                            {count(project.issues)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>상세 기여 이력</CardTitle>
              <CardDescription>
                작성일이 최근인 순서로 표시해요. 제목을 누르면 GitHub 원문이
                열려요.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-col gap-4 sm:flex-row">
                <label className="min-w-0 flex-1 space-y-2 text-sm font-medium">
                  <span className="block">저장소 필터</span>
                  <select
                    value={query.repository ?? ""}
                    disabled={loading}
                    onChange={(event) =>
                      filter({ repository: event.target.value || null })
                    }
                    className="h-11 w-full min-w-0 rounded-md border bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <option value="">모든 저장소</option>
                    {data.projects.map((project) => (
                      <option
                        key={project.repository}
                        value={project.repository.toLowerCase()}
                      >
                        {project.repository}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0 space-y-2 text-sm font-medium sm:w-44">
                  <span className="block">기여 유형</span>
                  <select
                    value={query.kind}
                    disabled={loading}
                    onChange={(event) =>
                      filter({ kind: event.target.value as ContributionFilter })
                    }
                    className="h-11 w-full rounded-md border bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <option value="all">전체</option>
                    <option value="pr">PR</option>
                    <option value="merged">Merged PR</option>
                    <option value="issue">Issue</option>
                  </select>
                </label>
              </div>
              {!loading && !error && (
                <>
                  <p role="status" className="text-sm text-muted-foreground">
                    검색 결과 {count(data.pagination.totalItems)}건 ·{" "}
                    {data.pagination.page} / {data.pagination.totalPages} 페이지
                  </p>
                  {data.items.length === 0 ? (
                    <p className="rounded-lg bg-secondary/50 p-4 text-sm leading-6">
                      현재 조건에서 수집된 이력이 없어요. 조회하지 못한 항목은
                      위의 수집 범위를 확인해주세요.
                    </p>
                  ) : (
                    <ul className="divide-y">
                      {data.items.map((item) => (
                        <li key={item.id} className="space-y-3 py-5 first:pt-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline">
                              {item.kind === "pr" ? "PR" : "Issue"}
                            </Badge>
                            <Badge
                              variant={
                                item.status === "merged"
                                  ? "default"
                                  : "secondary"
                              }
                            >
                              {item.status === "merged"
                                ? "Merged"
                                : item.status === "open"
                                  ? "Open"
                                  : "Closed"}
                            </Badge>
                            {item.kind === "pr" && item.merged === null && (
                              <span className="text-xs text-muted-foreground">
                                병합 여부 확인 불가
                              </span>
                            )}
                          </div>
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block rounded-sm text-base leading-7 font-medium break-words underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            {item.title}
                            <ExternalLink
                              aria-label="새 탭에서 열기"
                              className="ml-2 inline size-4 align-text-bottom text-muted-foreground"
                            />
                          </a>
                          <p className="text-sm leading-6 break-all text-muted-foreground">
                            {item.repository} #{item.number}
                            <br />
                            작성{" "}
                            <time dateTime={item.createdAt}>
                              {item.createdAt.slice(0, 10)}
                            </time>
                            {item.mergedAt && (
                              <>
                                {" "}
                                · 병합{" "}
                                <time dateTime={item.mergedAt}>
                                  {item.mergedAt.slice(0, 10)}
                                </time>
                              </>
                            )}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <nav
                    aria-label="상세 기여 이력 페이지"
                    className="flex items-center justify-between gap-3"
                  >
                    <Button
                      type="button"
                      variant="outline"
                      disabled={query.page <= 1}
                      onClick={() =>
                        setQuery((previous) => ({
                          ...previous,
                          page: previous.page - 1,
                        }))
                      }
                    >
                      이전
                    </Button>
                    <span className="text-sm tabular-nums">
                      {data.pagination.page} / {data.pagination.totalPages}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={query.page >= data.pagination.totalPages}
                      onClick={() =>
                        setQuery((previous) => ({
                          ...previous,
                          page: previous.page + 1,
                        }))
                      }
                    >
                      다음
                    </Button>
                  </nav>
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
