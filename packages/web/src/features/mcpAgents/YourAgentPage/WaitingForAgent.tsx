import type { ReactNode } from "react";

import { t } from "@/i18n";

import "./waitingForAgent.css";

type Props = {
  client: string;
  /** Other ways to connect, at the end of the strip. */
  children?: ReactNode;
};

/** The connect card's foot until the person's agent connects, which the page shows the moment it happens. */
export function WaitingForAgent({ client, children }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 border-t bg-app-backdrop/60 px-6 py-3 text-sm text-muted-foreground max-sm:flex-col max-sm:items-start max-sm:px-4">
      <p role="status" className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="waiting-for-agent-pulse mx-1 size-2 shrink-0 rounded-full bg-brand"
        />
        {t("mcpAgents.waiting", { client })}
      </p>
      <div className="flex gap-x-5 max-sm:flex-col max-sm:items-start">{children}</div>
    </div>
  );
}
