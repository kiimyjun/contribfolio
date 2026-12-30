import Image from "next/image";
import {
  ArrowUpRight,
  BookMarked,
  Building2,
  CalendarDays,
  LoaderCircle,
  MapPin,
  X,
} from "lucide-react";
import { Octicon } from "@/components/contribution-status";
import type {
  ContributionCounts,
  ProjectContributions,
} from "@/lib/github/contributions";
import type { GitHubProfile } from "@/lib/github/profile";
import { cn } from "@/lib/utils";

export function formatCount(value: number | null) {
  return value === null ? "—" : value.toLocaleString("ko-KR");
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("block animate-pulse rounded-md bg-secondary", className)}
    />
  );
}

const panel = "rounded-xl border bg-card";

export function ProfilePanel({ profile }: { profile: GitHubProfile | null }) {
  if (!profile)
    return (
      <section
        aria-busy="true"
        aria-label="프로필 불러오는 중"
        className={cn(panel, "p-5")}
      >
        <div className="flex items-center gap-4">
          <Skeleton className="size-16 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        </div>
        <Skeleton className="mt-5 h-4 w-full" />
        <Skeleton className="mt-2 h-4 w-4/5" />
      </section>
    );

  const details = [
    profile.company && { icon: Building2, text: profile.company },
    profile.location && { icon: MapPin, text: profile.location },
    {
      icon: CalendarDays,
      text: `${profile.createdAt.slice(0, 10).replaceAll("-", ".")} 가입`,
    },
    {
      icon: BookMarked,
      text: `공개 저장소 ${profile.publicRepos.toLocaleString("ko-KR")}개`,
    },
  ].filter(Boolean) as { icon: typeof MapPin; text: string }[];

  return (
    <section
      aria-label={`${profile.username}의 공개 프로필`}
      className={cn(panel, "p-5")}
    >
      <div className="flex items-center gap-4">
        <Image
          src={profile.avatarUrl}
          alt=""
          width={64}
          height={64}
          unoptimized
          className="size-16 shrink-0 rounded-full border"
        />
        <div className="min-w-0">
          <h1 className="truncate text-lg leading-tight font-semibold">
            {profile.name || profile.username}
          </h1>
          <a
            href={profile.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`@${profile.username} GitHub 프로필, 새 탭에서 열기`}
            className="mt-1 inline-flex items-center gap-1 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            @{profile.username}
            <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </a>
        </div>
      </div>
      {profile.bio && (
        <p className="mt-4 line-clamp-3 text-sm leading-6 break-words whitespace-pre-wrap text-foreground/80">
          {profile.bio}
        </p>
      )}
      <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
        {details.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-2.5">
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SummaryPanel({
  summary,
  loading,
}: {
  summary: ContributionCounts | null;
  loading: boolean;
}) {
  const rate =
    summary?.prs && summary.mergedPrs !== null
      ? Math.round((summary.mergedPrs / summary.prs) * 100)
      : null;
  const cells = [
    { label: "PR", value: summary?.prs ?? null, icon: "git-pull-request" },
    { label: "Merged", value: summary?.mergedPrs ?? null, icon: "git-merge" },
    { label: "Issue", value: summary?.issues ?? null, icon: "issue-opened" },
  ] as const;

  return (
    <section aria-label="외부 기여 요약" className={cn(panel, "p-5")}>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted-foreground">
          외부 기여 요약
        </h2>
        {loading && (
          <LoaderCircle
            aria-label="갱신 중"
            className="size-4 animate-spin text-muted-foreground"
          />
        )}
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2">
        {cells.map(({ label, value, icon }) => (
          <div key={label} className="rounded-lg bg-secondary/60 px-3 py-3">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Octicon
                name={icon}
                className={cn(
                  "size-3.5",
                  icon === "git-merge" && "text-merged",
                )}
              />
              {label}
            </dt>
            <dd className="mt-1.5 text-2xl font-semibold tabular-nums">
              {summary ? formatCount(value) : <Skeleton className="h-7 w-8" />}
            </dd>
          </div>
        ))}
      </dl>
      {rate !== null && (
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>PR 병합률</span>
            <span className="font-medium text-foreground tabular-nums">
              {rate}%
            </span>
          </div>
          <div
            role="meter"
            aria-label="PR 병합률"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={rate}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"
          >
            <div
              className="h-full rounded-full bg-merged"
              style={{ width: `${rate}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

export function ProjectsPanel({
  projects,
  active,
  onSelect,
}: {
  projects: ProjectContributions[] | null;
  active: string | null;
  onSelect: (repository: string | null) => void;
}) {
  return (
    <section aria-label="프로젝트별 기여" className={panel}>
      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <h2 className="text-sm font-medium text-muted-foreground">
          프로젝트{" "}
          {projects && (
            <span className="text-foreground tabular-nums">
              {projects.length}
            </span>
          )}
        </h2>
        {active && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X aria-hidden="true" className="size-3" />
            필터 해제
          </button>
        )}
      </div>
      {!projects ? (
        <div className="space-y-3 px-5 pb-5">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-11 w-full" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-muted-foreground">
          수집된 외부 프로젝트가 없어요.
        </p>
      ) : (
        <ul className="px-2 pb-2">
          {projects.map((project) => {
            const key = project.repository.toLowerCase();
            const [owner, name] = project.repository.split("/");
            const selected = active === key;
            return (
              <li key={key}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelect(selected ? null : key)}
                  className="group w-full rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-secondary/70 focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-secondary"
                >
                  <span className="flex min-w-0 items-baseline text-sm">
                    <span className="min-w-0 truncate text-muted-foreground">
                      {owner}/
                    </span>
                    <span className="min-w-0 shrink-[0.2] truncate font-medium">
                      {name}
                    </span>
                  </span>
                  <span className="mt-1.5 flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Octicon name="git-pull-request" className="size-3.5" />
                      {formatCount(project.prs)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Octicon
                        name="git-merge"
                        className="size-3.5 text-merged"
                      />
                      {formatCount(project.mergedPrs)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Octicon name="issue-opened" className="size-3.5" />
                      {formatCount(project.issues)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
