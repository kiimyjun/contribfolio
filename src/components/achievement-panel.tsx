"use client";

import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RotateCw,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type TouchEvent,
} from "react";
import { LoginForm } from "@/components/account-menu";
import { Skeleton } from "@/components/dashboard-sidebar";
import { Button } from "@/components/ui/button";
import {
  ACHIEVEMENT_IDS,
  ACHIEVEMENTS,
  adjacentAchievement,
  type AchievementId,
  type AchievementTier,
} from "@/lib/achievements/definitions";
import type {
  AchievementResult,
  AchievementsData,
  SourceCount,
} from "@/lib/achievements/types";
import type { AchievementState } from "@/lib/client/achievement-store";
import { ApiRequestError } from "@/lib/client/api-resource";
import {
  achievementStore,
  useAchievements,
} from "@/lib/client/use-achievements";
import { sessionStore } from "@/lib/client/use-session";
import { cn } from "@/lib/utils";

/**
 * The multiplier GitHub shows for a tier. The first tier has none. GitHub's
 * badge artwork may not be reused without permission, so it is only linked to.
 */
const TIER_LABEL: Partial<
  Record<AchievementTier, { text: string; className: string }>
> = {
  Bronze: { text: "x2", className: "border-tier-bronze" },
  Silver: { text: "x3", className: "border-tier-silver" },
  Gold: { text: "x4", className: "border-tier-gold" },
};

const format = (value: number) => value.toLocaleString("en-US");

function sourceText(source: SourceCount) {
  return source.status === "unavailable" ? "—" : format(source.count);
}

function percentText({ estimate: { minimum, percent } }: AchievementResult) {
  return `${minimum && percent < 100 ? "최소 " : ""}${percent}%`;
}

/** Says where the tier comes from, and why it can differ from the count. */
function badgeNote({ badge, estimate }: AchievementResult) {
  if (badge.status === "unavailable") return "GitHub 배지를 확인하지 못했어요.";
  if (badge.status === "not_shown")
    return "공개 프로필에 이 배지가 보이지 않아요.";
  if (estimate.raised) return "GitHub 배지 등급을 기준으로 보정했어요.";
  if (estimate.next?.remaining === 0)
    return `GitHub 배지는 아직 ${badge.tier}예요.`;
  return "GitHub 프로필에서 확인한 등급이에요.";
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
  const { badge, progress, sources } = result;
  const { count, minimum, next, percent } = result.estimate;
  const earned = badge.status === "earned" ? badge.tier : null;
  // Without a badge to go by, a count of zero does not prove a locked badge.
  const guess = progress.tier === "Locked" ? null : progress.tier;
  const label = earned && TIER_LABEL[earned];
  return (
    <article>
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">
          {badge.status === "not_shown" ? (
            name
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
        {earned ? "GitHub 등급" : "예상 등급"}{" "}
        <span
          className={cn((earned ?? guess) && "font-medium text-foreground")}
        >
          {earned ?? guess ?? "미확인"}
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
          {minimum && "최소 "}
          <span className="text-2xl font-semibold text-foreground">
            {format(count)}
          </span>
          개{next && ` / ${format(next.threshold)}`}
        </p>
        <p className="text-sm font-medium">{percentText(result)}</p>
      </div>
      <div
        role="progressbar"
        aria-label={`${name} 진행률`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={percentText(result)}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"
      >
        <div
          className="h-full rounded-full bg-merged"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-2.5 text-xs font-medium">
        {!next
          ? "MAX LEVEL"
          : next.remaining
            ? `${next.tier}까지 ${unit} ${minimum ? "최대 " : ""}${format(next.remaining)}개 남음`
            : `${next.tier} 기준 ${format(next.threshold)}개 충족`}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{badgeNote(result)}</p>
      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
        API 집계 Public {sourceText(sources.public)} · Private{" "}
        {sourceText(sources.private)}
        {result.partial && (
          <>
            {" · "}
            <span className="whitespace-nowrap text-destructive">
              {sources.public.status === "unavailable" &&
              sources.private.status === "unavailable"
                ? "조회하지 못함"
                : "일부만 조회됨"}
            </span>
          </>
        )}
      </p>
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

function IconButton({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none",
        className,
      )}
      {...props}
    />
  );
}

function AchievementSlide({
  state,
  username,
}: {
  state: AchievementState | undefined;
  username: string;
}) {
  const message =
    state?.error instanceof ApiRequestError ? state.error.message : null;
  return (
    <>
      {message && (
        <p
          role="alert"
          className={cn(
            "text-xs leading-5 text-destructive",
            state?.data && "mb-3",
          )}
        >
          {message}
        </p>
      )}
      {state?.data
        ? state.data.achievements.map((result) => (
            <Achievement key={result.id} result={result} username={username} />
          ))
        : !message && (
            <div aria-busy="true" aria-label="진행률 불러오는 중">
              <Skeleton className="h-9 w-28" />
              <Skeleton className="mt-4 h-8 w-full" />
              <Skeleton className="mt-2 h-1.5 w-full" />
              <Skeleton className="mt-3 h-14 w-2/3" />
            </div>
          )}
    </>
  );
}

const SWIPE_DISTANCE = 40;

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
  const states = useAchievements();
  const [active, setActive] = useState<AchievementId>("pull-shark");
  const [direction, setDirection] = useState<1 | -1 | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const all = ACHIEVEMENT_IDS.map((id) => states[id]);
  const expired = all.some(
    (state) =>
      state?.error instanceof ApiRequestError &&
      (state.error.code === "SESSION_EXPIRED" ||
        state.error.code === "UNAUTHENTICATED"),
  );
  // Another tab may have switched accounts since this page loaded.
  const switched = all.some(
    (state) => state?.data && state.data.userId !== userId,
  );

  useEffect(() => {
    void achievementStore().load(active);
  }, [active]);
  useEffect(() => {
    if (expired) sessionStore().expire();
    else if (switched) void sessionStore().reload();
  }, [expired, switched]);

  function move(offset: 1 | -1) {
    setDirection(offset);
    setActive(adjacentAchievement(active, offset));
  }
  function handleKey(event: KeyboardEvent) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowRight" ? 1 : -1);
  }
  function startTouch({ touches }: TouchEvent) {
    touch.current =
      touches.length === 1
        ? { x: touches[0].clientX, y: touches[0].clientY }
        : null;
  }
  function endTouch({ changedTouches }: TouchEvent) {
    if (!touch.current) return;
    const x = changedTouches[0].clientX - touch.current.x;
    const y = changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(x) >= SWIPE_DISTANCE && Math.abs(x) > Math.abs(y) * 1.5)
      move(x < 0 ? 1 : -1);
  }

  const hidden = expired || switched;
  const state = states[active];
  const loading = !state || state.loading;
  const position = `${ACHIEVEMENT_IDS.indexOf(active) + 1}/${ACHIEVEMENT_IDS.length}`;
  // The app's access is the same for every badge, so any answer describes it.
  const shared = hidden
    ? null
    : (state?.data ?? all.find((item) => item?.data)?.data);
  return (
    <Panel>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className={title}>Achievement Progress</h2>
        <div className="-mr-1.5 flex items-center">
          <div
            role="group"
            aria-label="배지 전환"
            onKeyDown={handleKey}
            className="flex items-center"
          >
            <IconButton aria-label="이전 배지" onClick={() => move(-1)}>
              <ChevronLeft aria-hidden="true" className="size-3.5" />
            </IconButton>
            <span
              aria-hidden="true"
              className="px-0.5 text-xs text-muted-foreground tabular-nums"
            >
              {position}
            </span>
            <span aria-live="polite" className="sr-only">
              {ACHIEVEMENTS[active].name}, {position}
            </span>
            <IconButton aria-label="다음 배지" onClick={() => move(1)}>
              <ChevronRight aria-hidden="true" className="size-3.5" />
            </IconButton>
          </div>
          <IconButton
            aria-label="진행률 다시 조회"
            disabled={loading}
            onClick={() => void achievementStore().refresh(active)}
          >
            <RotateCw
              aria-hidden="true"
              className={cn("size-3.5", loading && "animate-spin")}
            />
          </IconButton>
        </div>
      </div>
      {/* Every badge shares one grid cell, so switching never changes the height. */}
      <div
        className="grid touch-pan-y"
        onTouchStart={startTouch}
        onTouchEnd={endTouch}
        onTouchCancel={() => (touch.current = null)}
      >
        {ACHIEVEMENT_IDS.map((id) => (
          <div
            key={id}
            inert={id !== active}
            className={cn(
              "col-start-1 row-start-1 min-w-0",
              id !== active
                ? "invisible"
                : direction &&
                    "animate-[badge-in_180ms_ease-out] motion-reduce:animate-none",
              direction === -1 && "[--badge-from:-0.75rem]",
            )}
          >
            <AchievementSlide
              state={hidden ? undefined : states[id]}
              username={username}
            />
          </div>
        ))}
      </div>
      {shared && (
        <>
          <PrivateScope data={shared} installUrl={installUrl} />
          <p className="mt-3 border-t pt-3 text-xs leading-5 text-muted-foreground">
            삭제되었거나 접근 권한이 없는 저장소의 기여 내역은 집계되지 않아
            실제 GitHub 배지 진행률과 차이가 있을 수 있습니다.
            <br />
            마지막 조회{" "}
            {state?.data ? (
              <time dateTime={state.data.fetchedAt} className="tabular-nums">
                {new Date(state.data.fetchedAt).toLocaleString("ko-KR", {
                  month: "long",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            ) : (
              "—"
            )}
          </p>
        </>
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
