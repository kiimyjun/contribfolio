"use client";

import { ArrowDown, ArrowUp, LoaderCircle, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ContributionStatus } from "@/components/contribution-status";
import { ReadmePreview } from "@/components/readme-preview";
import { CopyCodeBlock } from "@/components/copy-code-block";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ApiFailureResponse } from "@/lib/github/api-error";
import type { ContributionItem } from "@/lib/github/contributions";
import {
  createReadmeDocument,
  getDefaultSelections,
  parseContributionId,
  parsePublicIssueUrl,
  pruneIssueSelections,
  PORTFOLIO_DESCRIPTION_LIMIT,
  PORTFOLIO_ISSUE_LIMIT,
  PORTFOLIO_SELECTION_LIMIT,
  PORTFOLIO_TITLE_LIMIT,
  repositoryName,
  selectionFor,
  type PortfolioApiResponse,
  type PortfolioData,
  type PortfolioSelection,
} from "@/lib/github/portfolio";
import {
  DEFAULT_ACTION_REF,
  ACTION_WORKFLOW_PATH,
  renderActionWorkflow,
  renderActionReadme,
  type ReadmeLayout,
} from "@/lib/github/readme-action";

const inputStyle =
  "h-11 w-full rounded-md border bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-ring";
type ExportState =
  | { kind: "idle" | "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: PortfolioData; actionRef: string };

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
        if (controller.signal.reason === "timeout") throw new Error();
        return;
      }
      if ("error" in payload)
        setState({
          kind: "error",
          message:
            payload.error.message +
            (payload.error.retryAfterSeconds
              ? ` (약 ${Math.ceil(payload.error.retryAfterSeconds / 60)}분 후 재시도)`
              : ""),
        });
      else if (response.ok)
        setState({
          kind: "ready",
          data: payload.portfolio,
          actionRef: payload.actionRef || DEFAULT_ACTION_REF,
        });
      else throw new Error();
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
          같은 저장소의 PR과 Issue를 묶고, 클릭하면 원문으로 이동하는 카드를
          만들어요.
        </CardDescription>
      </CardHeader>
      {state.kind === "ready" ? (
        <PortfolioEditor data={state.data} actionRef={state.actionRef} />
      ) : (
        <CardContent className="space-y-4">
          <p className="text-sm leading-6 text-muted-foreground">
            대표 PR과 관련 Issue를 선택하고 Actions 설정을 한 번 등록하세요.
            카드 이미지가 내 저장소에 자동으로 저장되고 매일 갱신돼요.
          </p>
          {state.kind === "error" && (
            <p role="alert" className="text-sm text-destructive">
              {state.message}
            </p>
          )}
          {state.kind === "loading" && (
            <p role="status" className="text-sm text-muted-foreground">
              공개 기여를 불러오고 있어요.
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

function PortfolioEditor({
  data,
  actionRef,
}: {
  data: PortfolioData;
  actionRef: string;
}) {
  const prefix = useId();
  const [selections, setSelections] = useState<PortfolioSelection[]>(() =>
    getDefaultSelections(data),
  );
  const [extraIssues, setExtraIssues] = useState<ContributionItem[]>([]);
  const [heading, setHeading] = useState("Open Source Contributions");
  const [search, setSearch] = useState("");
  const [mergedOnly, setMergedOnly] = useState(() =>
    data.prs.items.some((item) => item.merged === true),
  );
  const [layout, setLayout] = useState<ReadmeLayout>("linked");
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
  const document = selectedPrs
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
  let workflow = "";
  let codeError = "";
  if (document) {
    try {
      code = renderActionReadme(document, layout);
      workflow = renderActionWorkflow(document, actionRef);
    } catch (error) {
      codeError =
        error instanceof Error ? error.message : "공유 코드를 만들지 못했어요.";
    }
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
    const groups = [...document!.groups];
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

  return (
    <CardContent className="min-w-0 space-y-8">
      {data.prs.items.length === 0 ? (
        <p
          role="status"
          className="rounded-lg bg-secondary/50 p-4 text-sm leading-6"
        >
          수집된 외부 PR이 없어 아직 README를 만들 수 없어요.
        </p>
      ) : (
        <>
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">1. 대표 PR 선택</h3>
            <p className="text-sm leading-6 text-muted-foreground">
              수집한 최신 PR {data.prs.items.length}건 중에서 골라요.{" "}
              {data.prs.coverage.status === "partial" &&
                "전체 활동 중 일부만 수집됐어요. "}
              카드는 저장소별로 묶고, 숫자는 선택한 기여만 집계해요.
            </p>
            <label htmlFor={`${prefix}-search`} className="sr-only">
              포트폴리오 PR 검색
            </label>
            <input
              id={`${prefix}-search`}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="저장소 이름·PR 제목으로 검색"
              className={inputStyle}
            />
            <div className="flex flex-wrap justify-between gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={mergedOnly}
                  onChange={(event) => setMergedOnly(event.target.checked)}
                  className="size-4 accent-primary"
                />
                병합된 PR만 보기
              </label>
              <p role="status">
                PR {selectedPrs} / 6개 · Issue {selectedIssues} / 6개 선택
              </p>
            </div>
            <div className="max-h-80 space-y-4 overflow-y-auto rounded-lg border p-3">
              {repositories.length === 0 && (
                <p className="p-2 text-sm text-muted-foreground">
                  현재 조건의 PR이 없어요. 검색어나 병합 필터를 바꿔보세요.
                </p>
              )}
              {repositories.map((repository) => (
                <fieldset key={repository} className="space-y-2">
                  <legend className="mb-2 px-1 text-sm font-semibold">
                    {repositoryName(repository)}
                  </legend>
                  {candidates
                    .filter(
                      (item) => item.repository.toLowerCase() === repository,
                    )
                    .map((item) => {
                      const checked = selections.some(
                        (selected) => selected.id === item.id,
                      );
                      return (
                        <label
                          key={item.id}
                          className="flex cursor-pointer items-start gap-3 rounded-md bg-secondary/40 p-3 has-checked:ring-1 has-checked:ring-ring has-disabled:opacity-50"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!checked && selectedPrs >= 6}
                            onChange={() => toggle(item)}
                            aria-label={`${repositoryName(item.repository)} PR #${item.number} 선택`}
                            className="mt-1 size-4 shrink-0 accent-primary"
                          />
                          <span className="min-w-0 space-y-1">
                            <span className="flex flex-wrap items-center gap-3">
                              <span className="text-xs text-muted-foreground">
                                PR #{item.number}
                              </span>
                              <ContributionStatus item={item} />
                            </span>
                            <span className="block text-sm leading-6 break-words">
                              {item.title}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                </fieldset>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold">2. 저장소별 기여 편집</h3>
            <label
              htmlFor={`${prefix}-heading`}
              className="block space-y-2 text-sm font-medium"
            >
              <span>포트폴리오 제목</span>
              <input
                id={`${prefix}-heading`}
                value={heading}
                maxLength={48}
                onChange={(event) => {
                  setHeading(event.target.value);
                }}
                className={inputStyle}
              />
            </label>
            {document?.groups.map((group, groupIndex) => (
              <section
                key={group.repository}
                aria-label={`${group.name} 기여 편집`}
                className="space-y-5 rounded-xl border bg-background/40 p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <a
                    href={group.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 text-lg font-semibold break-all underline-offset-4 hover:underline"
                  >
                    {group.name} ↗
                  </a>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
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
                      aria-label={`${groupIndex + 1}번째 저장소 아래로 이동`}
                      disabled={groupIndex === document.groups.length - 1}
                      onClick={() => moveGroup(groupIndex, 1)}
                    >
                      <ArrowDown aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                </div>
                {[group.prs, group.issues].map((items, kindIndex) => (
                  <div key={kindIndex} className="space-y-3">
                    {items.map((entry, entryIndex) => {
                      const selection = selections.find(
                        (item) => item.id === entry.id,
                      )!;
                      const label = `${entry.kind === "pr" ? "PR" : "Issue"} #${entry.number}`;
                      return (
                        <div
                          key={entry.id}
                          className="space-y-3 rounded-lg border bg-card p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <a
                              href={entry.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm underline-offset-4 hover:underline"
                            >
                              {label} ↗
                            </a>
                            <ContributionStatus item={entry} />
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`${label} 위로 이동`}
                                disabled={entryIndex === 0}
                                onClick={() => moveEntry(entry.id, -1)}
                              >
                                <ArrowUp
                                  aria-hidden="true"
                                  className="size-4"
                                />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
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
                          </div>
                          <label className="block space-y-2 text-sm">
                            <span>{label} 표시 제목</span>
                            <input
                              value={selection.title}
                              maxLength={PORTFOLIO_TITLE_LIMIT}
                              onChange={(event) =>
                                update(
                                  selections.map((item) =>
                                    item.id === entry.id
                                      ? { ...item, title: event.target.value }
                                      : item,
                                  ),
                                )
                              }
                              className={inputStyle}
                            />
                          </label>
                          <label className="block space-y-2 text-sm">
                            <span>{label} 기여 설명 (선택)</span>
                            <input
                              value={selection.description}
                              maxLength={PORTFOLIO_DESCRIPTION_LIMIT}
                              onChange={(event) =>
                                update(
                                  selections.map((item) =>
                                    item.id === entry.id
                                      ? {
                                          ...item,
                                          description: event.target.value,
                                        }
                                      : item,
                                  ),
                                )
                              }
                              placeholder="함께 보여줄 설명을 적어주세요"
                              className={inputStyle}
                            />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                ))}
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
              </section>
            ))}
            {!document && (
              <p className="text-sm text-muted-foreground">
                저장소 카드를 만들려면 PR을 하나 이상 선택해주세요.
              </p>
            )}
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold">3. README 카드 미리보기</h3>
            <div
              role="group"
              aria-label="README 이미지 삽입 방식"
              className="flex flex-wrap gap-2"
            >
              <Button
                type="button"
                variant={layout === "linked" ? "default" : "outline"}
                aria-pressed={layout === "linked"}
                onClick={() => setLayout("linked")}
              >
                카드별 원문 링크
              </Button>
              <Button
                type="button"
                variant={layout === "overview" ? "default" : "outline"}
                aria-pressed={layout === "overview"}
                onClick={() => setLayout("overview")}
              >
                전체 이미지 한 장
              </Button>
            </div>
            {document && <ReadmePreview document={document} layout={layout} />}
            <p className="text-sm leading-6 text-muted-foreground">
              {layout === "linked"
                ? "저장소와 PR·Issue 카드를 누르면 해당 원문으로 이동해요."
                : "전체 포트폴리오를 한 장의 이미지로 표시해요. 카드별 원문 링크가 필요하면 위의 카드별 원문 링크 방식을 선택하세요."}{" "}
              병합된 PR은 GitHub 공식 보라색 아이콘으로 표시해요.
            </p>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold">
              4. GitHub Actions 한 번 설정하기
            </h3>
            <p className="text-sm leading-6 text-muted-foreground">
              프로필 저장소{" "}
              <code>
                {data.username}/{data.username}
              </code>
              에 <code>{ACTION_WORKFLOW_PATH}</code> 파일을 만들고 아래 코드를
              붙여 넣으세요. GitHub가 자동으로 발급하는 토큰을 사용하므로 개인
              토큰을 따로 입력할 필요 없어요.
            </p>
            {codeError && (
              <p role="alert" className="text-sm text-destructive">
                {codeError}
              </p>
            )}
            <CopyCodeBlock
              id={`${prefix}-workflow`}
              label="GitHub Actions YAML 코드"
              buttonLabel="Actions 코드 복사"
              value={workflow}
              rows={10}
            />
            <p className="text-sm leading-6 text-muted-foreground">
              저장한 뒤{" "}
              <a
                href={`https://github.com/${data.username}/${data.username}/actions`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4"
              >
                Actions
              </a>
              에서 <strong>Update contribfolio cards → Run workflow</strong>를
              한 번 실행하세요. 이후에는 매일 자동으로 카드 이미지를 생성하고
              저장소에 저장해요.
            </p>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold">
              5. README에 이미지 코드 붙여 넣기
            </h3>
            <p className="text-sm leading-6 text-muted-foreground">
              첫 Actions 실행이 끝나면 아래 코드를 프로필 저장소의{" "}
              <code>README.md</code>에 붙여 넣으세요. 이미지를 다운로드하거나
              직접 업로드할 필요 없어요.
            </p>
            <CopyCodeBlock
              id={`${prefix}-code`}
              label="README Markdown 코드"
              buttonLabel="README 코드 복사"
              value={code}
              rows={layout === "overview" ? 2 : 9}
            />
            <p className="text-sm leading-6 text-muted-foreground">
              GitHub의 Preview에서 카드를 확인하세요. 코드를 코드 블록으로
              감싸지 마세요. 표시할 PR이나 설명을 바꾸면 Actions YAML도 새
              코드로 교체하세요. 이미지는 내 저장소의{" "}
              <code>profile-contribfolio/</code>에 보관돼요.
            </p>
          </div>
        </>
      )}
    </CardContent>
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
    const timeout = setTimeout(() => controller.abort("timeout"), 15_000);
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        repository: parsed.repository,
        number: String(parsed.number),
      });
      const response = await fetch(
        `/api/github/users/${encodeURIComponent(username)}/portfolio/issue?${params}`,
        { signal: controller.signal, cache: "no-store" },
      );
      const payload: { issue: ContributionItem } | ApiFailureResponse =
        await response.json();
      if (controller.signal.aborted) {
        if (controller.signal.reason === "timeout") throw new Error();
        return;
      }
      if ("error" in payload) setError(payload.error.message);
      else if (response.ok) {
        onAdd(payload.issue);
        setUrl("");
      } else throw new Error();
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout")
        setError("Issue를 불러오지 못했어요. 잠시 후 다시 시도해주세요.");
    } finally {
      clearTimeout(timeout);
      if (!controller.signal.aborted || controller.signal.reason === "timeout")
        setLoading(false);
    }
  }
  return (
    <div className="space-y-3 border-t pt-4">
      <h4 className="text-sm font-semibold">함께 보여줄 Issue 선택</h4>
      <p className="text-xs leading-6 text-muted-foreground">
        같은 저장소의 내 Issue를 고르거나, 다른 사람이 작성한 공개 Issue를 URL로
        추가할 수 있어요. PR과 관련된 항목을 직접 골라주세요.
      </p>
      {unavailable && (
        <p className="text-sm text-muted-foreground">
          내 Issue 목록을 조회하지 못했어요. 공개 Issue URL로 추가할 수 있어요.
        </p>
      )}
      {issues.map((issue) => (
        <label
          key={issue.id}
          className="flex items-start gap-3 rounded-md bg-secondary/40 p-3"
        >
          <input
            type="checkbox"
            checked={selected.includes(issue.id)}
            disabled={!selected.includes(issue.id) && full}
            onChange={() => onToggle(issue)}
            aria-label={`${repositoryName(repository)} Issue #${issue.number} 선택`}
            className="mt-1 size-4 shrink-0 accent-primary"
          />
          <span className="min-w-0">
            <span className="text-xs text-muted-foreground">
              Issue #{issue.number}
            </span>
            <span className="mt-1 block text-sm leading-6 break-words">
              {issue.title}
            </span>
          </span>
        </label>
      ))}
      <label htmlFor={id} className="block text-sm">
        공개 Issue URL
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={id}
          type="url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://github.com/…/issues/123"
          className={`${inputStyle} min-w-0 flex-1`}
        />
        <Button
          type="button"
          variant="outline"
          disabled={loading || full || !url.trim()}
          onClick={() => void add()}
        >
          {loading ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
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
  );
}
