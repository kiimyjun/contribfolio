"use client";

import { RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import { LoginForm } from "@/components/account-menu";
import { Skeleton } from "@/components/dashboard-sidebar";
import { Button } from "@/components/ui/button";
import {
  ACHIEVEMENTS,
  type AchievementId,
} from "@/lib/achievements/definitions";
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

const TIER_COLOR: Record<AchievementProgress["tier"], string> = {
  Locked: "text-muted-foreground",
  Base: "text-merged",
  Bronze: "text-tier-bronze",
  Silver: "text-tier-silver",
  Gold: "text-tier-gold",
};

const ICONS: Record<AchievementId, string[]> = {
  // A fin above the water.
  "pull-shark": [
    "M10.5 25.5C12.4 16.6 18.3 11 28 10c-3.3 4.4-3.9 9.7-1.2 15.5Z",
    "M8 28.4c2 0 2 1.6 4 1.6s2-1.6 4-1.6 2 1.6 4 1.6 2-1.6 4-1.6 2 1.6 4 1.6 2-1.6 4-1.6v2.2c-2 0-2 1.6-4 1.6s-2-1.6-4-1.6-2 1.6-4 1.6-2-1.6-4-1.6-2 1.6-4 1.6-2-1.6-4-1.6Z",
  ],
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

function Achievement({ result }: { result: AchievementResult }) {
  const { name, unit } = ACHIEVEMENTS[result.id];
  const { count, tier, next, percent } = result.progress;
  return (
    <article>
      <div className="flex items-center gap-3">
        <svg
          viewBox="0 0 40 40"
          aria-hidden="true"
          fill="currentColor"
          className={cn("size-10 shrink-0", TIER_COLOR[tier])}
        >
          <circle
            cx="20"
            cy="20"
            r="18.75"
            fill="var(--secondary)"
            stroke="currentColor"
            strokeWidth="2.5"
          />
          {ICONS[result.id].map((path) => (
            <path key={path} d={path} />
          ))}
        </svg>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{name}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{tier}</span>
            {next && (
              <>
                {" "}
                <span aria-hidden="true">→</span>
                <span className="sr-only">다음 등급</span> {next.tier}
              </>
            )}
          </p>
        </div>
      </div>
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
  installUrl,
}: {
  userId: number;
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
              <Achievement key={result.id} result={result} />
            ))}
          </div>
          <PrivateScope data={shown} installUrl={installUrl} />
          <p className="mt-3 border-t pt-3 text-xs leading-5 text-muted-foreground">
            추정치라서 GitHub의 실제 배지와 다를 수 있어요.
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
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className="h-9 w-28" />
            </div>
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
