"use client";

import { ArrowUpRight, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import { LoginForm } from "@/components/account-menu";
import { Skeleton } from "@/components/dashboard-sidebar";
import { Button } from "@/components/ui/button";
import { ACHIEVEMENTS } from "@/lib/achievements/definitions";
import type { AchievementProgress } from "@/lib/achievements/progress";
import type {
  AchievementResult,
  AchievementsData,
  SourceCount,
} from "@/lib/achievements/types";
import { useApiResource, type ResourceSpec } from "@/lib/client/api-resource";
import { sessionStore } from "@/lib/client/use-session";
import { cn } from "@/lib/utils";

const RESOURCE: ResourceSpec<AchievementsData> = {
  timeoutMs: 25_000,
  fallback: "진행률을 불러오지 못했어요. 잠시 후 다시 시도해주세요.",
  select: (payload) =>
    payload && typeof payload === "object" && "achievements" in payload
      ? (payload as AchievementsData)
      : undefined,
};

/**
 * The multiplier GitHub shows for a tier. The first tier has none. GitHub's
 * badge artwork may not be reused without permission, so it is only linked to.
 */
const TIER_LABEL: Partial<
  Record<AchievementProgress["tier"], { text: string; className: string }>
> = {
  Bronze: { text: "x2", className: "border-tier-bronze" },
  Silver: { text: "x3", className: "border-tier-silver" },
  Gold: { text: "x4", className: "border-tier-gold" },
};

const format = (value: number) => value.toLocaleString("en-US");

function sourceText(source: SourceCount) {
  return source.status === "unavailable" ? "—" : format(source.count);
}

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <section
      aria-label="Achievement Progress"
      className="rounded-xl border bg-card p-5"
    >
      {children}
    </section>
  );
}

const title = "text-sm font-medium text-muted-foreground";

function Achievement({
  result,
  username,
}: {
  result: AchievementResult;
  username: string;
}) {
  const { name, unit } = ACHIEVEMENTS[result.id];
  const { count, tier, next, percent } = result.progress;
  const label = TIER_LABEL[tier];
  return (
    <article>
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">
          {tier === "Locked" ? (
            <span className="text-muted-foreground">{name}</span>
          ) : (
            <a
              href={`https://github.com/${username}?achievement=${result.id}&tab=achievements`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${name}, GitHub 공식 배지 새 탭에서 열기`}
              className="inline-flex items-center gap-1 rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              {name}
              <ArrowUpRight
                aria-hidden="true"
                className="size-3.5 text-muted-foreground"
              />
            </a>
          )}
        </h3>
        {label && (
          <span
            className={cn(
              "rounded-full border px-2 text-xs leading-5 font-semibold",
              label.className,
            )}
          >
            {label.text}
          </span>
        )}
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        <span
          className={cn(tier !== "Locked" && "font-medium text-foreground")}
        >
          {tier}
        </span>
        {next && (
          <>
            {" "}
            <span aria-hidden="true">→</span>
            <span className="sr-only">다음 등급</span> {next.tier}
          </>
        )}
      </p>
      <div className="mt-4 flex items-baseline justify-between gap-3 tabular-nums">
        <p className="text-xs text-muted-foreground">
          <span className="text-2xl font-semibold text-foreground">
            {format(count)}
          </span>
          {next && ` / ${format(next.threshold)}`}
        </p>
        <p className="text-sm font-medium">{percent}%</p>
      </div>
      <div
        role="progressbar"
        aria-label={`${name} 진행률`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"
      >
        <div
          className="h-full rounded-full bg-merged"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-2.5 text-xs font-medium">
        {next
          ? `${format(next.remaining)} ${next.remaining === 1 ? unit.one : unit.other} until ${next.tier}`
          : "MAX LEVEL"}
      </p>
      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
        Public {sourceText(result.sources.public)} · Private{" "}
        {sourceText(result.sources.private)}
      </p>
      {result.partial && (
        <p role="status" className="mt-3 text-xs leading-5 text-destructive">
          일부 PR을 조회하지 못했어요. 실제보다 적게 표시될 수 있어요.
        </p>
      )}
    </article>
  );
}

function PrivateScope({
  data,
  installUrl,
}: {
  data: AchievementsData;
  installUrl: string;
}) {
  const source = data.achievements[0].sources.private;
  const reason = source.status === "unavailable" ? source.reason : null;
  if (reason === "not_installed" || reason === "not_permitted")
    return (
      <div className="mt-4 rounded-lg bg-secondary/60 p-3">
        <p className="text-xs leading-5">
          {reason === "not_installed"
            ? "비공개 PR은 아직 포함되지 않았어요. 연결할 저장소를 GitHub에서 고르면 함께 집계해요."
            : "비공개 PR을 읽을 권한이 없어요. GitHub App의 Pull requests 읽기 권한을 승인해주세요."}
        </p>
        <Button asChild variant="outline" size="sm" className="mt-2.5 h-8">
          <a href={installUrl}>
            {reason === "not_installed" ? "비공개 저장소 연결" : "권한 확인"}
          </a>
        </Button>
      </div>
    );
  return (
    <p className="mt-3 text-xs leading-5 text-muted-foreground">
      {data.selectedRepositoriesOnly
        ? "비공개 PR은 직접 고른 저장소만 집계해요."
        : "비공개 PR은 GitHub App을 설치한 계정과 조직만 집계해요."}{" "}
      <a
        href={installUrl}
        className="rounded-sm text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
      >
        범위 변경
      </a>
    </p>
  );
}

/** Render only for the signed-in user's own profile. */
export function AchievementPanel({
  userId,
  username,
  installUrl,
}: {
  userId: number;
  username: string;
  installUrl: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const { data, error, loading } = useApiResource(
    "/api/me/achievements",
    attempt,
    RESOURCE,
  );
  const expired =
    error?.code === "SESSION_EXPIRED" || error?.code === "UNAUTHENTICATED";
  // Another tab may have switched accounts since this page loaded.
  const switched = data !== null && data.userId !== userId;

  useEffect(() => {
    if (expired) sessionStore().expire();
    else if (switched) void sessionStore().reload();
  }, [expired, switched]);

  const shown = switched || expired ? null : data;
  return (
    <Panel>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className={title}>
          Achievement Progress
          <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-xs">
            Estimated
          </span>
        </h2>
        <button
          type="button"
          aria-label="진행률 다시 조회"
          disabled={loading}
          onClick={() => setAttempt((value) => value + 1)}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none"
        >
          <RotateCw
            aria-hidden="true"
            className={cn("size-3.5", loading && "animate-spin")}
          />
        </button>
      </div>
      {error && !expired && (
        <p
          role="alert"
          className={cn("text-xs leading-5 text-destructive", shown && "mb-3")}
        >
          {error.message}
        </p>
      )}
      {shown ? (
        <>
          <div className="space-y-6">
            {shown.achievements.map((result) => (
              <Achievement
                key={result.id}
                result={result}
                username={username}
              />
            ))}
          </div>
          <PrivateScope data={shown} installUrl={installUrl} />
          <p className="mt-3 border-t pt-3 text-xs leading-5 text-muted-foreground">
            삭제된 저장소의 기여 내역은 집계되지 않아 실제 진행률과 차이가 있을
            수 있습니다.
            <br />
            마지막 조회{" "}
            <time dateTime={shown.fetchedAt} className="tabular-nums">
              {new Date(shown.fetchedAt).toLocaleString("ko-KR", {
                month: "long",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          </p>
        </>
      ) : (
        !error && (
          <div aria-busy="true" aria-label="진행률 불러오는 중">
            <Skeleton className="h-9 w-28" />
            <Skeleton className="mt-4 h-8 w-full" />
            <Skeleton className="mt-2 h-1.5 w-full" />
            <Skeleton className="mt-3 h-9 w-2/3" />
          </div>
        )
      )}
    </Panel>
  );
}

export function AchievementExpiredPanel({ username }: { username: string }) {
  return (
    <Panel>
      <h2 className={title}>Achievement Progress</h2>
      <p role="alert" className="mt-3 mb-3 text-xs leading-5">
        로그인이 만료됐거나 권한이 해제됐어요. 다시 로그인하면 진행률을 볼 수
        있어요.
      </p>
      <LoginForm username={username}>다시 로그인</LoginForm>
    </Panel>
  );
}
