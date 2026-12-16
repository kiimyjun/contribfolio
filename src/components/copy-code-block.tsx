"use client";

import { Check, Copy } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function CopyCodeBlock({
  id,
  label,
  buttonLabel,
  value,
  rows = 8,
}: {
  id: string;
  label: string;
  buttonLabel: string;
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
    <div className="space-y-3">
      <Button type="button" disabled={!value} onClick={() => void copy()}>
        {copied ? (
          <Check aria-hidden="true" className="size-4" />
        ) : (
          <Copy aria-hidden="true" className="size-4" />
        )}
        {copied ? "복사 완료" : buttonLabel}
      </Button>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          자동 복사가 지원되지 않아요. 아래 선택된 코드를 직접 복사해주세요.
        </p>
      )}
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <textarea
        ref={textarea}
        id={id}
        readOnly
        value={value}
        rows={rows}
        spellCheck={false}
        className="w-full resize-y rounded-md border bg-background p-4 font-mono text-sm leading-6 focus-visible:outline-2 focus-visible:outline-ring"
      />
    </div>
  );
}
