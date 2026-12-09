import { cn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { SandboxState } from "./sandboxText";

/** A sandbox's state with its dot, as a row shows it or, with `pill`, as the panel's header does. */
export function SandboxStateLabel({
  state,
  pill = false,
}: {
  state: SandboxState;
  pill?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs",
        pill && "rounded-full px-2 py-0.5 text-[11px] font-medium",
        pill && PILL_COLOURS[state],
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", DOT_COLOURS[state])} />
      {t(`sandboxes.state.${state}`)}
    </span>
  );
}

const DOT_COLOURS: Record<SandboxState, string> = {
  running: "bg-green-700",
  starting: "bg-amber-500",
  stopped: "bg-muted-foreground/60",
  failed: "bg-destructive",
};

const PILL_COLOURS: Record<SandboxState, string> = {
  running: "bg-green-100 text-green-800",
  starting: "bg-amber-100 text-amber-800",
  stopped: "bg-muted text-muted-foreground",
  failed: "bg-destructive/10 text-destructive",
};
