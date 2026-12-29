import { ArrowClockwise, WarningCircle } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  onRetry: () => void;
};

/** The calm alert shown when recent activity could not load. */
export function AgentActivityError({ onRetry }: Props) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-border px-4 py-4"
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
        <WarningCircle size={14} weight="bold" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-sm font-medium">
        {t("mcpAgents.activity.loadFailed")}
      </span>
      <Button variant="outline" className="max-sm:h-11" onClick={onRetry}>
        <ArrowClockwise size={13} aria-hidden />
        {t("mcpAgents.activity.tryAgain")}
      </Button>
    </div>
  );
}
