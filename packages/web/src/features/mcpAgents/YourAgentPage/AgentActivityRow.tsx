import { CaretDown, CaretUp } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { cn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { agentActivityRowWord } from "../agentActivityLabel";
import { AgentActivityDetails } from "./AgentActivityDetails";
import type { AgentActivityRow as ActivityRow } from "./agentActivityRows";
import { agentActivityTime } from "./agentActivityTime";
import { activityRowLook } from "./outcomeLooks";

type Props = {
  row: ActivityRow;
  rowKey: string;
  showCaller: boolean;
  now: Date;
  freshCalls: ReadonlyMap<string, number>;
};

/** One call or group of identical answered calls, with its details disclosure. */
export function AgentActivityRow({ row, rowKey, showCaller, now, freshCalls }: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const newest = row.calls[0];
  if (!newest) return null;
  const { Icon, tile } = activityRowLook({ outcome: row.outcome, readOnly: row.readOnly });
  const count = row.calls.length;
  const grouped = count > 1;
  let freshBatch: number | null = null;
  for (const call of row.calls) {
    const batch = freshCalls.get(call.id);
    if (batch !== undefined && (freshBatch === null || batch > freshBatch)) freshBatch = batch;
  }
  const tinted = freshBatch !== null && row.outcome === "ANSWERED_BY_BROCCOLI";
  const time = agentActivityTime(newest.calledAt, now);
  const word = agentActivityRowWord({ outcome: row.outcome, readOnly: row.readOnly });
  const read = row.outcome === "ANSWERED_BY_BROCCOLI" && row.readOnly;
  const hasMeta = showCaller || word !== "";
  const countLabel = t("mcpAgents.activity.callCount", { count: String(count) });
  const buttonLabel = grouped
    ? open
      ? t("mcpAgents.activity.hideCalls", { count: String(count) })
      : countLabel
    : open
      ? t("mcpAgents.activity.hideDetails")
      : t("mcpAgents.activity.details");

  return (
    <li className="relative isolate flex flex-wrap items-center gap-x-3 border-t border-border px-3 py-2.5 pl-4 first:border-t-0">
      {tinted && (
        <span
          key={freshBatch}
          aria-hidden
          className="agent-activity-tint pointer-events-none absolute inset-0 -z-10"
        />
      )}
      <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg", tile)}>
        <Icon size={14} weight="bold" aria-hidden />
      </span>
      <div data-activity-anchor={`row:${rowKey}`} className="min-w-0 flex-1">
        <div title={row.title} className="agent-activity-title text-sm font-medium text-foreground">
          {row.title}
        </div>
        {read && <span className="sr-only">{t("mcpAgents.activity.read")}</span>}
        <div
          className={cn(
            "agent-activity-muted min-w-0 gap-x-1.5 text-[12.5px] leading-[18px]",
            hasMeta
              ? "flex flex-nowrap items-center max-sm:flex-wrap"
              : "hidden max-sm:flex max-sm:flex-wrap max-sm:items-center",
          )}
        >
          {showCaller && (
            <span title={row.caller.label} className="min-w-0 wrap-anywhere sm:truncate">
              {row.caller.label}
            </span>
          )}
          {word !== "" && (
            <span className="flex shrink-0 items-center gap-x-1.5 whitespace-nowrap">
              {showCaller && <span aria-hidden>·</span>}
              <span
                className={cn(
                  "shrink-0",
                  row.outcome === "ANSWERED_BY_BROCCOLI"
                    ? "font-semibold text-brand-deep"
                    : "font-medium text-foreground",
                )}
              >
                {word}
              </span>
            </span>
          )}
          <span className="flex shrink-0 items-center gap-x-1.5 whitespace-nowrap tabular-nums sm:hidden">
            {hasMeta && <span aria-hidden>·</span>}
            {time}
          </span>
        </div>
      </div>
      <span className="agent-activity-muted hidden shrink-0 text-[12.5px] leading-[18px] tabular-nums sm:block">
        {time}
      </span>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={buttonLabel}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-lg px-1.5 text-[12.5px] leading-[18px] font-semibold text-brand-deep hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring max-sm:min-h-11 max-sm:min-w-11"
      >
        {grouped && <span>{countLabel}</span>}
        {open ? (
          <CaretUp size={12} weight="bold" aria-hidden />
        ) : (
          <CaretDown size={12} weight="bold" aria-hidden />
        )}
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="mb-0.5 ml-10 mt-2 basis-full rounded-[10px] bg-app-backdrop px-3 py-2"
      >
        {open && <AgentActivityDetails calls={row.calls} />}
      </div>
    </li>
  );
}
