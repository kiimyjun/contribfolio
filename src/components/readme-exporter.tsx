"use client";

import Image from "next/image";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  LoaderCircle,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  createReadmeDocument,
  getDefaultSelections,
  PORTFOLIO_DESCRIPTION_LIMIT,
  PORTFOLIO_SELECTION_LIMIT,
  PORTFOLIO_TITLE_LIMIT,
  readmeFilename,
  renderReadmeMarkdown,
  renderReadmeSvg,
  type PortfolioApiResponse,
  type PortfolioData,
  type PortfolioSelection,
} from "@/lib/github/portfolio";

type ExportState =
  | { kind: "idle" | "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: PortfolioData };

export function ReadmeExporter({ username }: { username: string }) {
  const [state, setState] = useState<ExportState>({ kind: "idle" });
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function load() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const timeout = setTimeout(() => controller.abort("timeout"), 25_000);
    setState({ kind: "loading" });
    try {
      const response = await fetch(
        `/api/github/users/${encodeURIComponent(username)}/portfolio`,
        { signal: controller.signal, cache: "no-store" },
      );
      const payload: PortfolioApiResponse = await response.json();
      if (controller.signal.aborted) {
        if (controller.signal.reason === "timeout") throw new Error("timeout");
        return;
      }
      if ("error" in payload) {
        const retry = payload.error.retryAfterSeconds;
        setState({
          kind: "error",
          message:
            payload.error.message +
            (retry ? ` (재시도까지 약 ${Math.ceil(retry / 60)}분)` : ""),
        });
      } else if (response.ok && "portfolio" in payload)
        setState({ kind: "ready", data: payload.portfolio });
      else throw new Error("Invalid portfolio response");
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout")
        setState({
          kind: "error",
          message:
            "README 자료를 불러오지 못했어요. 잠시 후 다시 시도해주세요.",
        });
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) active.current = null;
    }
  }

  return (
    <Card aria-label="README 포트폴리오 만들기">
      <CardHeader>
        <CardTitle className="text-2xl">기여를 README 포트폴리오로</CardTitle>
        <CardDescription>
          contribfolio의 남색·민트색 카드에 대표 PR을 담고, GitHub 프로필에 넣을
          코드를 복사해요.
        </CardDescription>
      </CardHeader>
      {state.kind === "ready" ? (
        <PortfolioEditor data={state.data} />
      ) : (
        <CardContent className="space-y-4">
          <p className="text-sm leading-6 text-muted-foreground">
            최대 6개의 PR을 골라 제목과 기여 설명을 편집할 수 있어요. 이미지와
            Markdown을 함께 제공해요.
          </p>
          {state.kind === "error" && (
            <p role="alert" className="text-sm text-destructive">
              {state.message}
            </p>
          )}
          {state.kind === "loading" && (
            <p role="status" className="text-sm text-muted-foreground">
              선택할 공개 PR을 불러오고 있어요.
            </p>
          )}
          <Button
            type="button"
            onClick={() => void load()}
            disabled={state.kind === "loading"}
          >
            {state.kind === "loading" && (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            )}
            {state.kind === "error" ? "README 자료 다시 조회" : "README 만들기"}
          </Button>
        </CardContent>
      )}
    </Card>
  );
}

function PortfolioEditor({ data }: { data: PortfolioData }) {
  const prefix = useId();
  const [selections, setSelections] = useState<PortfolioSelection[]>(() =>
    getDefaultSelections(data),
  );
  const [heading, setHeading] = useState("Open Source Contributions");
  const [search, setSearch] = useState("");
  const [mergedOnly, setMergedOnly] = useState(() =>
    data.prs.items.some((item) => item.merged === true),
  );
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">(
    "idle",
  );
  const codeRef = useRef<HTMLTextAreaElement>(null);
  const document = selections.length
    ? createReadmeDocument(data, selections, heading)
    : null;
  const svg = document ? renderReadmeSvg(document) : "";
  const markdown = document ? renderReadmeMarkdown(document) : "";
  const filename = readmeFilename(data.username);
  const filtered = data.prs.items.filter(
    (item) =>
      (!mergedOnly || item.merged === true) &&
      `${item.repository} ${item.title} #${item.number}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );

  function update(next: PortfolioSelection[]) {
    setSelections(next);
    setCopyState("idle");
  }
  function toggle(id: string) {
    if (selections.some((item) => item.id === id))
      update(selections.filter((item) => item.id !== id));
    else if (selections.length < PORTFOLIO_SELECTION_LIMIT) {
      const item = data.prs.items.find((item) => item.id === id)!;
      update([
        ...selections,
        {
          id,
          title: Array.from(item.title)
            .slice(0, PORTFOLIO_TITLE_LIMIT)
            .join(""),
          description: "",
        },
      ]);
    }
  }
  function move(index: number, offset: number) {
    const next = [...selections];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    update(next);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopyState("copied");
    } catch {
      setCopyState("error");
      codeRef.current?.focus();
      codeRef.current?.select();
    }
  }

  return (
    <CardContent className="min-w-0 space-y-8">
      {data.prs.items.length === 0 ? (
        <p
          role="status"
          className="rounded-lg bg-secondary/50 p-4 text-sm leading-6"
        >
          수집된 외부 PR이 없어 아직 README를 만들 수 없어요. 다른 사용자를
          검색해보세요.
        </p>
      ) : (
        <>
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">1. 대표 PR 선택</h3>
            <p className="text-sm leading-6 text-muted-foreground">
              수집한 최신 {data.prs.items.length}건 안에서 선택해요.{" "}
              {data.prs.coverage.status === "partial" &&
                "전체 활동 중 일부만 수집됐어요. "}
              기여 조회의 페이지·필터와 별도로 선택하며, 요약 숫자는 선택한 PR만
              집계해요.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label htmlFor={`${prefix}-search`} className="sr-only">
                포트폴리오 PR 검색
              </label>
              <input
                id={`${prefix}-search`}
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="저장소·PR 제목으로 검색"
                className="h-11 min-w-0 flex-1 rounded-md border bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-ring"
              />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={mergedOnly}
                  onChange={(event) => setMergedOnly(event.target.checked)}
                  className="size-4 accent-primary"
                />
                병합된 PR만 보기
              </label>
            </div>
            <p role="status" className="text-sm text-primary">
              {selections.length} / {PORTFOLIO_SELECTION_LIMIT}개 선택 · 현재
              목록 {filtered.length}건
            </p>
            <fieldset className="max-h-72 space-y-2 overflow-y-auto rounded-lg border p-3">
              <legend className="sr-only">대표 PR 목록</legend>
              {filtered.length === 0 && (
                <p className="p-2 text-sm text-muted-foreground">
                  현재 조건의 PR이 없어요. 검색어나 병합 필터를 바꿔보세요.
                </p>
              )}
              {filtered.map((item) => {
                const checked = selections.some(
                  (selected) => selected.id === item.id,
                );
                return (
                  <label
                    key={item.id}
                    className="flex cursor-pointer items-start gap-3 rounded-md bg-secondary/40 p-3 has-checked:ring-1 has-checked:ring-primary has-disabled:cursor-not-allowed has-disabled:opacity-50"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={
                        !checked &&
                        selections.length >= PORTFOLIO_SELECTION_LIMIT
                      }
                      onChange={() => toggle(item.id)}
                      aria-label={`${item.repository} #${item.number} 선택`}
                      className="mt-1 size-4 shrink-0 accent-primary"
                    />
                    <span className="min-w-0 space-y-1">
                      <span className="block text-sm leading-6 break-all text-primary">
                        {item.repository} #{item.number} ·{" "}
                        {item.status === "merged"
                          ? "Merged"
                          : item.status === "open"
                            ? "Open"
                            : "Closed"}
                        {item.merged === null && " · 병합 여부 확인 불가"}
                      </span>
                      <span className="block text-sm leading-6 break-words">
                        {item.title}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold">2. 내용과 순서 편집</h3>
            <label
              className="block space-y-2 text-sm font-medium"
              htmlFor={`${prefix}-heading`}
            >
              <span>포트폴리오 제목</span>
              <input
                id={`${prefix}-heading`}
                value={heading}
                maxLength={48}
                onChange={(event) => {
                  setHeading(event.target.value);
                  setCopyState("idle");
                }}
                className="h-11 w-full rounded-md border bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-ring"
              />
            </label>
            {selections.map((selection, index) => {
              const item = data.prs.items.find(
                (item) => item.id === selection.id,
              )!;
              return (
                <div
                  key={selection.id}
                  className="space-y-3 rounded-lg border bg-background/40 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 text-sm break-all text-primary underline-offset-4 hover:underline"
                    >
                      {item.repository} #{item.number} ↗
                    </a>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${index + 1}번째 PR 위로 이동`}
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp aria-hidden="true" className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${index + 1}번째 PR 아래로 이동`}
                        disabled={index === selections.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown aria-hidden="true" className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${index + 1}번째 PR 선택 해제`}
                        onClick={() =>
                          update(
                            selections.filter(
                              (selected) => selected.id !== selection.id,
                            ),
                          )
                        }
                      >
                        <X aria-hidden="true" className="size-4" />
                      </Button>
                    </div>
                  </div>
                  <label
                    htmlFor={`${prefix}-title-${index}`}
                    className="block space-y-2 text-sm"
                  >
                    <span>표시 제목</span>
                    <input
                      id={`${prefix}-title-${index}`}
                      value={selection.title}
                      maxLength={PORTFOLIO_TITLE_LIMIT}
                      onChange={(event) =>
                        update(
                          selections.map((selected) =>
                            selected.id === selection.id
                              ? { ...selected, title: event.target.value }
                              : selected,
                          ),
                        )
                      }
                      className="h-11 w-full rounded-md border bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-ring"
                    />
                  </label>
                  <label
                    htmlFor={`${prefix}-description-${index}`}
                    className="block space-y-2 text-sm"
                  >
                    <span>기여 설명 (선택)</span>
                    <input
                      id={`${prefix}-description-${index}`}
                      value={selection.description}
                      maxLength={PORTFOLIO_DESCRIPTION_LIMIT}
                      onChange={(event) =>
                        update(
                          selections.map((selected) =>
                            selected.id === selection.id
                              ? { ...selected, description: event.target.value }
                              : selected,
                          ),
                        )
                      }
                      placeholder="해결한 문제와 변경 내용을 직접 적어주세요"
                      className="h-11 w-full rounded-md border bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-ring"
                    />
                  </label>
                </div>
              );
            })}
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold">3. 미리보기와 코드 추출</h3>
            {document ? (
              <Image
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                alt={`${data.username}의 선택한 PR 포트폴리오 미리보기`}
                width={880}
                height={252 + document.entries.length * 178 + 58}
                unoptimized
                className="h-auto w-full rounded-xl border"
              />
            ) : (
              <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
                미리보기를 보려면 PR을 하나 이상 선택해주세요.
              </p>
            )}
            <div className="flex flex-col gap-3 sm:flex-row">
              {document ? (
                <Button asChild>
                  <a
                    href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                    download={filename}
                  >
                    <Download aria-hidden="true" className="size-4" />
                    카드 이미지 다운로드
                  </a>
                </Button>
              ) : (
                <Button disabled>카드 이미지 다운로드</Button>
              )}
              <Button
                type="button"
                variant="outline"
                disabled={!document}
                onClick={() => void copy()}
              >
                {copyState === "copied" ? (
                  <Check aria-hidden="true" className="size-4" />
                ) : (
                  <Copy aria-hidden="true" className="size-4" />
                )}
                {copyState === "copied" ? "복사 완료" : "README 코드 복사"}
              </Button>
            </div>
            {copyState === "error" && (
              <p role="alert" className="text-sm text-destructive">
                자동 복사가 지원되지 않아요. 아래 선택된 코드를 직접
                복사해주세요.
              </p>
            )}
            <label
              htmlFor={`${prefix}-code`}
              className="block text-sm font-medium"
            >
              README Markdown 코드
            </label>
            <textarea
              ref={codeRef}
              id={`${prefix}-code`}
              readOnly
              value={markdown}
              rows={9}
              spellCheck={false}
              className="w-full resize-y rounded-md border bg-background p-4 font-mono text-sm leading-6 focus-visible:outline-2 focus-visible:outline-ring"
            />
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-6 text-muted-foreground">
              <li>
                카드 이미지를 다운로드하고, 공개 프로필 저장소{" "}
                <code>
                  {data.username}/{data.username}
                </code>
                의 <code>assets/{filename}</code> 경로에 올려주세요.
              </li>
              <li>
                코드를 복사해 같은 저장소 루트의 <code>README.md</code>에 붙여
                넣어주세요. 원문 PR 링크도 함께 들어가요.
              </li>
              <li>
                프로필에서 카드를 확인하세요. 생성 시점의 자료이며, 갱신하려면
                이미지와 코드를 다시 생성해주세요.
              </li>
            </ol>
            <p className="text-xs leading-6 text-muted-foreground">
              긴 제목·설명은 이미지에서 줄여 표시해요. 전체 편집 내용은
              Markdown에 포함돼요. 편집 내용은 이 화면에서만 유지되고 저장소에
              자동으로 올리지 않아요.
            </p>
          </div>
        </>
      )}
    </CardContent>
  );
}
