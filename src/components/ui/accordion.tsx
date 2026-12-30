"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Which sections are folded. Every section starts open. */
export function useAccordion() {
  const [closed, setClosed] = useState<string[]>([]);
  return {
    isOpen: (key: string) => !closed.includes(key),
    toggle: (key: string) =>
      setClosed((keys) =>
        keys.includes(key)
          ? keys.filter((item) => item !== key)
          : [...keys, key],
      ),
    openAll: () => setClosed([]),
  };
}

/** Folds the element whose ID is `controls`; hide that element when closed. */
export function AccordionTrigger({
  open,
  controls,
  className,
  children,
  ...props
}: { open: boolean; controls: string } & Omit<
  ComponentProps<"button">,
  "type" | "aria-expanded" | "aria-controls"
>) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      className={cn(
        "flex w-full items-center gap-2 text-left transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        className,
      )}
      {...props}
    >
      {children}
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "ml-auto size-4 shrink-0 transition-transform motion-reduce:transition-none",
          !open && "-rotate-90",
        )}
      />
    </button>
  );
}
