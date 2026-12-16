"use client";

import { ArrowRight, LoaderCircle, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/button";
import {
  GITHUB_USERNAME_ERROR,
  normalizeGitHubUsername,
} from "@/lib/github/username";
import { cn } from "@/lib/utils";

/**
 * Navigates to `/?user=<name>`. Without JavaScript the same URL is reached
 * through a plain GET form submission.
 */
export function SearchForm({
  variant,
  defaultValue = "",
  initialError,
  className,
}: {
  variant: "hero" | "compact";
  defaultValue?: string;
  initialError?: string;
  className?: string;
}) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [error, setError] = useState(initialError ?? null);
  const [pending, startTransition] = useTransition();
  const hero = variant === "hero";

  useEffect(() => {
    if (hero) return;
    function focusOnSlash(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.ctrlKey ||
        target?.closest("input, textarea, select, [contenteditable='true']")
      )
        return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    }
    window.addEventListener("keydown", focusOnSlash);
    return () => window.removeEventListener("keydown", focusOnSlash);
  }, [hero]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const username = normalizeGitHubUsername(value);
    if (!username) {
      setError(GITHUB_USERNAME_ERROR);
      input.current?.focus();
      return;
    }
    setError(null);
    startTransition(() => {
      router.push(`/?user=${encodeURIComponent(username)}`);
    });
  }

  return (
    <form
      action="/"
      method="get"
      role="search"
      noValidate
      onSubmit={handleSubmit}
      className={cn("w-full", className)}
    >
      <label htmlFor={id} className="sr-only">
        GitHub 사용자명
      </label>
      <div
        className={cn(
          "group relative flex items-center rounded-xl border bg-card transition-colors focus-within:border-ring",
          hero ? "h-14 p-1.5 pl-4 shadow-2xl shadow-black/40" : "h-10 pl-3",
          error && "border-destructive/60 focus-within:border-destructive",
        )}
      >
        <Search
          aria-hidden="true"
          className={cn(
            "shrink-0 text-muted-foreground",
            hero ? "size-5" : "size-4",
          )}
        />
        <input
          ref={input}
          id={id}
          name="user"
          type="search"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(null);
          }}
          placeholder={hero ? "GitHub 사용자명" : "사용자 검색"}
          maxLength={80}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent px-3 outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden",
            hero ? "text-base" : "text-sm",
          )}
        />
        {hero ? (
          <Button
            type="submit"
            disabled={pending}
            className="h-full px-4 sm:px-5"
          >
            {pending ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            ) : (
              <ArrowRight aria-hidden="true" className="size-4" />
            )}
            <span className="sr-only sm:not-sr-only">
              {pending ? "조회 중" : "대시보드 보기"}
            </span>
          </Button>
        ) : (
          <span className="flex h-full items-center pr-1.5">
            {pending ? (
              <LoaderCircle
                aria-label="조회 중"
                className="mx-1.5 size-4 animate-spin text-muted-foreground"
              />
            ) : (
              <kbd className="hidden rounded border bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground sm:block">
                /
              </kbd>
            )}
            <button type="submit" className="sr-only">
              검색
            </button>
          </span>
        )}
      </div>
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className={cn(
            "text-destructive",
            hero
              ? "mt-3 text-sm leading-6"
              : "absolute mt-2 max-w-sm rounded-md border border-destructive/40 bg-card p-3 text-xs leading-5 shadow-lg",
          )}
        >
          {error}
        </p>
      )}
    </form>
  );
}
