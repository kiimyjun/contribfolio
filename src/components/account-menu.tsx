"use client";

import { Github, LayoutDashboard, LogOut, Settings2, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { sessionStore, useSession } from "@/lib/client/use-session";
import type { SessionUser } from "@/lib/session";

export type LoginNotice = "denied" | "failed";

const NOTICES: Record<LoginNotice | "logout", string> = {
  denied: "GitHub 로그인을 취소했어요.",
  failed: "GitHub 로그인을 완료하지 못했어요. 다시 시도해주세요.",
  logout: "로그아웃하지 못했어요. 연결을 확인하고 다시 시도해주세요.",
};

/** Starts the login on the server and comes back to `username`'s dashboard. */
export function LoginForm({
  username,
  children,
  ...props
}: {
  username?: string;
  children: ReactNode;
} & ComponentProps<typeof Button>) {
  return (
    <form action="/api/auth/login" method="post" className="shrink-0">
      {username && <input type="hidden" name="user" value={username} />}
      <Button type="submit" variant="outline" size="sm" {...props}>
        <Github aria-hidden="true" className="size-4" />
        {children}
      </Button>
    </form>
  );
}

const itemStyle =
  "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring";

function UserMenu({
  user,
  installUrl,
  onLogout,
}: {
  user: SessionUser;
  installUrl: string;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: Event) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={container} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        aria-label={`@${user.login} 계정 메뉴`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className="block rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Image
          src={user.avatarUrl}
          alt=""
          width={32}
          height={32}
          unoptimized
          className="size-8 rounded-full border"
        />
      </button>
      <div
        id={id}
        hidden={!open}
        className="absolute right-0 z-40 mt-2 w-60 rounded-xl border bg-card p-1.5 text-left shadow-lg"
      >
        <p className="truncate px-2.5 py-2 text-xs text-muted-foreground">
          @{user.login} 계정으로 로그인했어요
        </p>
        <Link
          href={`/?user=${encodeURIComponent(user.login)}`}
          onClick={() => setOpen(false)}
          className={itemStyle}
        >
          <LayoutDashboard aria-hidden="true" className="size-4" />내 대시보드
        </Link>
        <a href={installUrl} className={itemStyle}>
          <Settings2 aria-hidden="true" className="size-4" />
          비공개 저장소 권한
        </a>
        <button type="button" onClick={onLogout} className={itemStyle}>
          <LogOut aria-hidden="true" className="size-4" />
          로그아웃
        </button>
      </div>
    </div>
  );
}

export function AccountMenu({
  username,
  loginNotice,
}: {
  username?: string;
  loginNotice?: LoginNotice;
}) {
  const session = useSession(true);
  const [notice, setNotice] = useState<keyof typeof NOTICES | null>(
    loginNotice ?? null,
  );

  useEffect(() => {
    if (!loginNotice) return;
    // Reloading or sharing the address should not repeat the message.
    const url = new URL(window.location.href);
    url.searchParams.delete("auth");
    window.history.replaceState(null, "", url);
  }, [loginNotice]);

  async function logout() {
    setNotice(null);
    if (!(await sessionStore().logout())) setNotice("logout");
  }

  return (
    <div className="relative shrink-0">
      {session.status === "loading" ? (
        <span
          aria-hidden="true"
          className="block size-8 animate-pulse rounded-full bg-secondary"
        />
      ) : session.user && session.installUrl ? (
        <UserMenu
          key={session.user.id}
          user={session.user}
          installUrl={session.installUrl}
          onLogout={() => void logout()}
        />
      ) : (
        <LoginForm username={username}>
          <span>
            <span className="hidden sm:inline">GitHub </span>로그인
          </span>
        </LoginForm>
      )}
      {notice && (
        <div
          role="alert"
          className="absolute right-0 z-40 mt-2 flex w-64 items-start gap-2 rounded-md border border-destructive/40 bg-card p-3 text-left text-xs leading-5 text-destructive shadow-lg"
        >
          <span className="flex-1">{NOTICES[notice]}</span>
          <button
            type="button"
            aria-label="알림 닫기"
            onClick={() => setNotice(null)}
            className="rounded-sm p-0.5 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
