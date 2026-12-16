"use client";

import { Check, Copy } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function CopyCodeBlock({
  id,
  label,
  filename,
  buttonLabel = "복사",
  value,
  rows = 8,
}: {
  id: string;
  label: string;
  filename: string;
  buttonLabel?: string;
  value: string;
  rows?: number;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [result, setResult] = useState<{
    value: string;
    copied: boolean;
  } | null>(null);
  const copied = result?.value === value && result.copied;
  const failed = result?.value === value && !result.copied;
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult({ value, copied: true });
    } catch {
      setResult({ value, copied: false });
      textarea.current?.focus();
      textarea.current?.select();
    }
  }
  return (
    <div className="overflow-hidden rounded-xl border bg-[#0c0c0e]">
      <div className="flex items-center justify-between gap-3 border-b bg-card px-4 py-2">
        <label
          htmlFor={id}
          className="truncate font-mono text-xs text-muted-foreground"
        >
          <span className="sr-only">{label}: </span>
          {filename}
        </label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!value}
          onClick={() => void copy()}
          className="h-8 shrink-0"
        >
          {copied ? (
            <Check aria-hidden="true" className="size-3.5 text-open" />
          ) : (
            <Copy aria-hidden="true" className="size-3.5" />
          )}
          {copied ? "복사됨" : buttonLabel}
        </Button>
      </div>
      {failed && (
        <p role="alert" className="border-b px-4 py-2 text-xs text-destructive">
          자동 복사가 지원되지 않아요. 아래 선택된 코드를 직접 복사해주세요.
        </p>
      )}
      <textarea
        ref={textarea}
        id={id}
        readOnly
        value={value}
        rows={rows}
        spellCheck={false}
        className="scrollbar-thin block w-full resize-y bg-transparent px-4 py-3 font-mono text-xs leading-5 text-foreground/90 outline-none focus-visible:bg-white/[0.02]"
      />
    </div>
  );
}
