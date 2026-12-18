import type { ReactNode } from "react";

import { cn } from "./class-names";

/** How a status reads in colour. */
export type StatusTone = "POSITIVE" | "NEGATIVE" | "PENDING" | "NEUTRAL";

const TONE_CLASS: Record<StatusTone, string> = {
  PENDING: "bg-amber-100 text-amber-900",
  POSITIVE: "bg-green-100 text-green-900",
  NEGATIVE: "bg-red-100 text-red-900",
  NEUTRAL: "bg-muted text-muted-foreground",
};

type Props = { tone: StatusTone; children: ReactNode; className?: string };

/** A status in its meaning's colour: waiting amber, positive green, negative muted red, neutral grey. */
export function StatusPill({ tone, children, className }: Props) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE_CLASS[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
