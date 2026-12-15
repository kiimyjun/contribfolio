"use client";

import Image from "next/image";
import { Building2, Github, LoaderCircle, MapPin, Search } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ContributionsPanel } from "@/components/contributions-panel";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { GitHubProfile, ProfileApiResponse } from "@/lib/github/profile";
import {
  GITHUB_USERNAME_ERROR,
  normalizeGitHubUsername,
} from "@/lib/github/username";

type SearchState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "success"; profile: GitHubProfile }
  | { kind: "error"; message: string; invalidInput?: boolean };

export function ProfileSearch() {
  const [input, setInput] = useState("");
  const [state, setState] = useState<SearchState>({ kind: "idle" });
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => () => activeRequest.current?.abort(), []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    activeRequest.current?.abort();

    const username = normalizeGitHubUsername(input);
    if (!username) {
      setState({
        kind: "error",
        message: GITHUB_USERNAME_ERROR,
        invalidInput: true,
      });
      return;
    }

    const controller = new AbortController();
    activeRequest.current = controller;
    const timeout = setTimeout(() => controller.abort("timeout"), 15_000);
    setState({ kind: "loading" });

    try {
      const response = await fetch(
        `/api/github/users/${encodeURIComponent(username)}`,
        { signal: controller.signal, cache: "no-store" },
      );
      const payload: ProfileApiResponse = await response.json();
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
          invalidInput: payload.error.code === "INVALID_USERNAME",
        });
      } else if (response.ok && "profile" in payload) {
        setState({ kind: "success", profile: payload.profile });
      } else {
        throw new Error("Invalid profile response");
      }
    } catch {
      if (controller.signal.aborted && controller.signal.reason !== "timeout") {
        return;
      }
      setState({
        kind: "error",
        message:
          "프로필을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해주세요.",
      });
    } finally {
      clearTimeout(timeout);
      if (activeRequest.current === controller) activeRequest.current = null;
    }
  }

  return (
    <section aria-label="GitHub 사용자 검색" className="space-y-6">
      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        <label
          htmlFor="github-username"
          className="block text-base font-semibold"
        >
          GitHub 사용자명
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Github
              aria-hidden="true"
              className="pointer-events-none absolute top-3.5 left-4 size-5 text-muted-foreground"
            />
            <input
              id="github-username"
              name="username"
              type="search"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="예: kiimyjun"
              maxLength={80}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={state.kind === "error" && state.invalidInput}
              aria-describedby={
                state.kind === "error"
                  ? "username-hint profile-search-error"
                  : "username-hint"
              }
              className="h-12 w-full rounded-md border bg-card pr-4 pl-12 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            />
          </div>
          <Button type="submit" size="lg" disabled={state.kind === "loading"}>
            {state.kind === "loading" ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-5 animate-spin"
              />
            ) : (
              <Search aria-hidden="true" className="size-5" />
            )}
            {state.kind === "loading" ? "조회 중" : "프로필 조회"}
          </Button>
        </div>
        <p
          id="username-hint"
          className="text-sm leading-6 text-muted-foreground"
        >
          로그인 없이 공개 프로필을 조회해요. 사용자명 앞의 @는 생략해도 돼요.
        </p>
      </form>

      {state.kind === "loading" && (
        <p role="status" className="text-base text-muted-foreground">
          GitHub에서 공개 프로필을 불러오고 있어요.
        </p>
      )}
      {state.kind === "error" && (
        <p
          id="profile-search-error"
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-base leading-7 text-destructive"
        >
          {state.message}
        </p>
      )}
      {state.kind === "success" && (
        <>
          <ProfileCard profile={state.profile} />
          <ContributionsPanel
            key={state.profile.username}
            username={state.profile.username}
          />
        </>
      )}
    </section>
  );
}

function ProfileCard({ profile }: { profile: GitHubProfile }) {
  return (
    <Card aria-label={`${profile.username}의 공개 프로필`} role="status">
      <CardHeader className="flex flex-col items-start gap-5 sm:flex-row">
        <Image
          src={profile.avatarUrl}
          alt={`${profile.name ?? profile.username}의 프로필 이미지`}
          width={80}
          height={80}
          unoptimized
          className="size-20 rounded-full border"
        />
        <div className="min-w-0 flex-1 space-y-2">
          <CardTitle className="break-words text-2xl">
            {profile.name || profile.username}
          </CardTitle>
          <a
            href={profile.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-sm text-base text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            aria-label={`@${profile.username} GitHub 프로필, 새 탭에서 열기`}
          >
            <Github aria-hidden="true" className="size-4" />@{profile.username}
          </a>
          <CardDescription className="whitespace-pre-wrap break-words">
            {profile.bio || "등록된 소개가 없어요."}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {(profile.company || profile.location) && (
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {profile.company && (
              <li className="flex items-center gap-2 break-all">
                <Building2 aria-hidden="true" className="size-4 shrink-0" />
                {profile.company}
              </li>
            )}
            {profile.location && (
              <li className="flex items-center gap-2 break-all">
                <MapPin aria-hidden="true" className="size-4 shrink-0" />
                {profile.location}
              </li>
            )}
          </ul>
        )}
        <dl className="grid grid-cols-2 gap-4 rounded-lg bg-secondary/50 p-4">
          <div>
            <dt className="text-sm text-muted-foreground">공개 저장소</dt>
            <dd className="mt-1 text-xl font-semibold">
              {profile.publicRepos.toLocaleString("ko-KR")}개
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">GitHub 가입일</dt>
            <dd className="mt-1 text-xl font-semibold">
              <time dateTime={profile.createdAt}>
                {profile.createdAt.slice(0, 10).replaceAll("-", ".")}
              </time>
            </dd>
          </div>
        </dl>
        <p className="text-sm leading-6 text-muted-foreground">
          조회 시각: {new Date(profile.fetchedAt).toLocaleString("ko-KR")}
          <br />
          최근 조회 결과를 재사용할 수 있어요. 공개 저장소 수는 기여 횟수와
          달라요.
        </p>
      </CardContent>
    </Card>
  );
}
