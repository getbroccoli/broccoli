import { ArrowUp } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { AgentActivityRow } from "./AgentActivityRow";
import type { AgentActivityRow as ActivityRow } from "./agentActivityRows";

/** How close to the top counts as reading the newest calls. */
const TOP_THRESHOLD_PX = 4;

/** A live batch of new calls, numbered so each batch can be observed once. */
export type ActivityArrival = {
  id: number;
  callIds: string[];
};

type Props = {
  rows: ActivityRow[];
  showCallers: boolean;
  now: Date;
  freshCallIds: ReadonlySet<string>;
  arrival: ActivityArrival | null;
  hasOlder: boolean;
  loadingOlder: boolean;
  olderFailed: boolean;
  onShowOlder: () => void;
  showEnd: boolean;
};

/** The bounded recent activity list: rows, older-page footer and the scrolled-down new-calls pill. */
export function AgentActivityList({
  rows,
  showCallers,
  now,
  freshCallIds,
  arrival,
  hasOlder,
  loadingOlder,
  olderFailed,
  onShowOlder,
  showEnd,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const scrollPosition = useRef({
    top: 0,
    height: 0,
    firstId: undefined as string | undefined,
  });
  const scrolledDown = useRef(false);
  const [unseenIds, setUnseenIds] = useState<string[]>([]);
  const firstId = rows[0]?.calls[0]?.id;

  useEffect(() => {
    if (!arrival || !scrolledDown.current) return;
    setUnseenIds((current) => Array.from(new Set([...current, ...arrival.callIds])));
  }, [arrival]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const previous = scrollPosition.current;
    const stillLoaded =
      previous.firstId !== undefined &&
      rows.some((row) => row.calls.some(({ id }) => id === previous.firstId));
    const prepended = stillLoaded && firstId !== undefined && firstId !== previous.firstId;
    if (prepended && previous.top > 0) {
      const grown = element.scrollHeight - previous.height;
      if (grown > 0) element.scrollTop = previous.top + grown;
    }
    scrollPosition.current = {
      top: element.scrollTop,
      height: element.scrollHeight,
      firstId,
    };
  });

  const handleScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    const top = element.scrollTop;
    const previousTop = scrollPosition.current.top;
    scrollPosition.current.top = top;
    const atTop = top <= TOP_THRESHOLD_PX;
    scrolledDown.current = !atTop;
    if (atTop || top < previousTop) {
      setUnseenIds((current) => (current.length === 0 ? current : []));
    }
  };

  const jumpToNew = () => {
    setUnseenIds([]);
    scrolledDown.current = false;
    scrollPosition.current.top = 0;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    listRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  };

  return (
    <div className="relative">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="agent-activity-box subtle-scrollbar rounded-2xl border border-border bg-background"
      >
        <ol ref={listRef} className="m-0 list-none p-0">
          {rows.map((row) => (
            <AgentActivityRow
              key={row.calls.at(-1)?.id ?? row.id}
              row={row}
              showCaller={showCallers}
              now={now}
              freshCallIds={freshCallIds}
            />
          ))}
        </ol>
        {hasOlder ? (
          <div className="flex flex-col items-center gap-1 border-t border-border px-3 py-3">
            <Button variant="outline" disabled={loadingOlder} onClick={onShowOlder}>
              {t("mcpAgents.activity.showOlder")}
            </Button>
            {olderFailed && (
              <p className="agent-activity-muted text-[12.5px] leading-[18px]">
                {t("mcpAgents.activity.loadOlderFailed")}
              </p>
            )}
          </div>
        ) : showEnd ? (
          <p className="agent-activity-muted border-t border-border px-3 py-3 text-center text-[12.5px] leading-[18px]">
            {t("mcpAgents.activity.endOfHistory")}
          </p>
        ) : null}
      </div>
      {unseenIds.length > 0 && (
        <button
          type="button"
          onClick={jumpToNew}
          className="absolute top-2.5 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-foreground px-3 text-[12.5px] leading-[18px] font-semibold whitespace-nowrap text-background shadow-[0_4px_14px_rgba(0,0,0,0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring sm:h-[30px] max-sm:h-11"
        >
          <ArrowUp size={12} weight="bold" aria-hidden />
          {t("mcpAgents.activity.newPill", { count: String(unseenIds.length) })}
        </button>
      )}
    </div>
  );
}
