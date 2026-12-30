"use client";

import { RotateCw, UserX } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { AccountMenu, type LoginNotice } from "@/components/account-menu";
import {
  AchievementExpiredPanel,
  AchievementPanel,
} from "@/components/achievement-panel";
import { Button } from "@/components/ui/button";
import { ContributionList } from "@/components/contribution-list";
import {
  ProfilePanel,
  ProjectsPanel,
  SummaryPanel,
} from "@/components/dashboard-sidebar";
import { Logo } from "@/components/logo";
import { ReadmeExporter } from "@/components/readme-exporter";
import { SearchForm } from "@/components/search-form";
import { useApiResource, type ResourceSpec } from "@/lib/client/api-resource";
import { isOwnProfile } from "@/lib/client/session-store";
import { useSession } from "@/lib/client/use-session";
import type {
  ContributionQuery,
  ContributionsData,
} from "@/lib/github/contributions";
import type { GitHubProfile } from "@/lib/github/profile";
import { cn } from "@/lib/utils";

const PROFILE: ResourceSpec<GitHubProfile> = {
  timeoutMs: 15_000,
  fallback:
    "프로필을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해주세요.",
  select: (payload) =>
    payload && typeof payload === "object" && "profile" in payload
      ? (payload.profile as GitHubProfile)
      : undefined,
};

const CONTRIBUTIONS: ResourceSpec<ContributionsData> = {
  timeoutMs: 25_000,
  fallback: "기여 이력을 불러오지 못했어요. 잠시 후 다시 시도해주세요.",
  select: (payload) =>
    payload && typeof payload === "object" && "contributions" in payload
      ? (payload.contributions as ContributionsData)
      : undefined,
};

const TABS = [
  { id: "activity", label: "기여 활동" },
  { id: "readme", label: "README 만들기" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function contributionsUrl(username: string, query: ContributionQuery) {
  const params = new URLSearchParams({
    page: String(query.page),
    kind: query.kind,
  });
  if (query.repository) params.set("repository", query.repository);
  return `/api/github/users/${encodeURIComponent(username)}/contributions?${params}`;
}

type LoginProps = { loginEnabled: boolean; loginNotice?: LoginNotice };

function TopBar({
  username,
  loginEnabled,
  loginNotice,
}: { username: string } & LoginProps) {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Logo compact={loginEnabled} />
        <SearchForm
          variant="compact"
          defaultValue={username}
          className="relative ml-auto max-w-xs min-w-0"
        />
        {loginEnabled && (
          <AccountMenu username={username} loginNotice={loginNotice} />
        )}
      </div>
    </header>
  );
}

export function Dashboard({
  username,
  ...login
}: { username: string } & LoginProps) {
  const session = useSession(login.loginEnabled);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const profile = useApiResource(
    `/api/github/users/${encodeURIComponent(username)}`,
    profileAttempt,
    PROFILE,
  );
  const [query, setQuery] = useState<ContributionQuery>({
    page: 1,
    kind: "all",
    repository: null,
  });
  const [contributionsAttempt, setContributionsAttempt] = useState(0);
  const contributions = useApiResource(
    contributionsUrl(username, query),
    contributionsAttempt,
    CONTRIBUTIONS,
  );
  const [tab, setTab] = useState<TabId>("activity");
  const [readmeOpened, setReadmeOpened] = useState(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const main = useRef<HTMLDivElement>(null);

  function openTab(next: TabId) {
    setTab(next);
    if (next === "readme") setReadmeOpened(true);
  }

  function updateQuery(next: Partial<ContributionQuery>) {
    setQuery((previous) => ({ ...previous, ...next }));
    if (main.current && main.current.getBoundingClientRect().top < 0)
      main.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function selectRepository(repository: string | null) {
    openTab("activity");
    updateQuery({ repository, page: 1 });
  }

  function handleTabKey(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next =
      (index + (event.key === "ArrowRight" ? 1 : -1) + TABS.length) %
      TABS.length;
    openTab(TABS[next].id);
    tabs.current[next]?.focus();
  }

  if (profile.error && !profile.data) {
    const missing = profile.error.code === "USER_NOT_FOUND";
    return (
      <div className="min-h-svh">
        <TopBar username={username} {...login} />
        <main className="mx-auto flex max-w-md flex-col items-center px-6 py-24 text-center">
          <span className="flex size-12 items-center justify-center rounded-full border bg-card">
            <UserX
              aria-hidden="true"
              className="size-5 text-muted-foreground"
            />
          </span>
          <h1 className="mt-5 text-xl font-semibold">
            {missing
              ? `@${username} 사용자를 찾을 수 없어요`
              : "프로필을 불러오지 못했어요"}
          </h1>
          <p
            role="alert"
            className="mt-2 text-sm leading-6 text-muted-foreground"
          >
            {profile.error.message}
          </p>
          {!missing && (
            <Button
              type="button"
              variant="outline"
              className="mt-6"
              onClick={() => setProfileAttempt((value) => value + 1)}
            >
              <RotateCw aria-hidden="true" className="size-4" />
              다시 시도
            </Button>
          )}
        </main>
      </div>
    );
  }

  const data = contributions.data;
  const itemCount = data?.summary
    ? data.summary.prs === null || data.summary.issues === null
      ? null
      : data.summary.prs + data.summary.issues
    : null;

  return (
    <div className="min-h-svh">
      <TopBar username={username} {...login} />
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-8 lg:py-8">
        <aside className="scrollbar-thin space-y-4 lg:sticky lg:top-24 lg:max-h-[calc(100svh-7rem)] lg:self-start lg:overflow-y-auto lg:pb-2">
          <ProfilePanel profile={profile.data} />
          <SummaryPanel
            summary={data?.summary ?? null}
            loading={contributions.loading && Boolean(data)}
          />
          {isOwnProfile(session, profile.data) ? (
            <AchievementPanel
              key={session.user!.id}
              userId={session.user!.id}
              username={session.user!.login}
              installUrl={session.installUrl!}
            />
          ) : (
            profile.data &&
            session.expiredUserId === profile.data.id && (
              <AchievementExpiredPanel username={username} />
            )
          )}
          <ProjectsPanel
            projects={data?.projects ?? null}
            active={query.repository}
            onSelect={selectRepository}
          />
        </aside>

        <div ref={main} className="min-w-0 scroll-mt-20">
          <div
            role="tablist"
            aria-label="대시보드 보기"
            className="sticky top-16 z-20 -mx-4 mb-6 flex gap-1 border-b bg-background/85 px-4 backdrop-blur-md sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
          >
            {TABS.map(({ id, label }, index) => (
              <button
                key={id}
                ref={(element) => {
                  tabs.current[index] = element;
                }}
                id={`tab-${id}`}
                type="button"
                role="tab"
                aria-selected={tab === id}
                aria-controls={`panel-${id}`}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => openTab(id)}
                onKeyDown={(event) => handleTabKey(event, index)}
                className={cn(
                  "relative inline-flex items-center gap-2 px-3 py-3.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  "after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full",
                  tab === id && "text-foreground after:bg-foreground",
                )}
              >
                {label}
                {id === "activity" && itemCount !== null && (
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-xs tabular-nums">
                    {itemCount}
                  </span>
                )}
              </button>
            ))}
          </div>

          <section
            id="panel-activity"
            role="tabpanel"
            aria-labelledby="tab-activity"
            hidden={tab !== "activity"}
          >
            <ContributionList
              data={data}
              loading={contributions.loading}
              error={contributions.error?.message ?? null}
              query={query}
              onQueryChange={updateQuery}
              onRetry={() => setContributionsAttempt((value) => value + 1)}
            />
          </section>
          <section
            id="panel-readme"
            role="tabpanel"
            aria-labelledby="tab-readme"
            hidden={tab !== "readme"}
          >
            {readmeOpened && <ReadmeExporter username={username} />}
          </section>
        </div>
      </div>
    </div>
  );
}
