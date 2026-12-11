import { cn } from "@getbroccoli/web-sdk/ui";

import type { OutcomeTone } from "./taskText";

const TONE_DOT: Record<OutcomeTone, string> = {
  POSITIVE: "bg-emerald-600",
  NEGATIVE: "bg-destructive",
  NEUTRAL: "bg-muted-foreground/40",
};

type Props = { tone: OutcomeTone };

/** A small dot in an outcome's tone, beside the outcome it belongs to. */
export function OutcomeDot({ tone }: Props) {
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE_DOT[tone])} />;
}
