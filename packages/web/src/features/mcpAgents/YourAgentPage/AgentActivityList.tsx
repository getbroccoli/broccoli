import { ArrowUp } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { AgentActivityRow } from "./AgentActivityRow";
import {
  type AgentActivityRow as ActivityRow,
  type KeyedAgentActivityRow,
  keyAgentActivityRows,
} from "./agentActivityRows";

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
  freshCalls: ReadonlyMap<string, number>;
  arrival: ActivityArrival | null;
  hasOlder: boolean;
  loadingOlder: boolean;
  olderFailed: boolean;
  onShowOlder: () => void;
  showEnd: boolean;
};

type KeyedRows = { signature: string; rows: KeyedAgentActivityRow[] };

type ScrollPosition = {
  top: number;
  firstId: string | undefined;
  anchorKey: string | undefined;
  anchorOffset: number;
};

/** The bounded recent activity list: rows, older-page footer and the scrolled-down new-calls pill. */
export function AgentActivityList({
  rows,
  showCallers,
  now,
  freshCalls,
  arrival,
  hasOlder,
  loadingOlder,
  olderFailed,
  onShowOlder,
  showEnd,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const endRef = useRef<HTMLParagraphElement>(null);
  const showOlderActivated = useRef(false);
  const scrollPosition = useRef<ScrollPosition>({
    top: 0,
    firstId: undefined,
    anchorKey: undefined,
    anchorOffset: 0,
  });
  const scrolledDown = useRef(false);
  const [unseenIds, setUnseenIds] = useState<string[]>([]);
  const [keyedRows, setKeyedRows] = useState<KeyedRows>({ signature: "", rows: [] });
  const rowsSignature = rows
    .map(
      (row) =>
        `${row.id}:${row.title}:${row.caller.label}:${row.calls.map(({ id }) => id).join(",")}`,
    )
    .join("|");
  let displayRows = keyedRows.rows;
  if (rowsSignature !== keyedRows.signature) {
    displayRows = keyAgentActivityRows(rows, keyedRows.rows);
    setKeyedRows({ signature: rowsSignature, rows: displayRows });
  }
  const firstId = displayRows[0]?.calls[0]?.id;

  useEffect(() => {
    if (!arrival || !scrolledDown.current) return;
    setUnseenIds((current) => Array.from(new Set([...current, ...arrival.callIds])));
  }, [arrival]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    const list = listRef.current;
    if (!element || !list) return;
    const previous = scrollPosition.current;
    const stillLoaded =
      previous.firstId !== undefined &&
      displayRows.some((row) => row.calls.some(({ id }) => id === previous.firstId));
    const prepended = stillLoaded && firstId !== undefined && firstId !== previous.firstId;
    if (prepended && previous.top > TOP_THRESHOLD_PX && previous.anchorKey) {
      const anchorRow = Array.from(
        list.querySelectorAll<HTMLElement>("[data-activity-anchor]"),
      ).find((child): child is HTMLElement => child.dataset.activityAnchor === previous.anchorKey);
      if (anchorRow) {
        const offset = anchorRow.getBoundingClientRect().top - element.getBoundingClientRect().top;
        element.scrollTop += offset - previous.anchorOffset;
      }
    }
    const anchor = measureAnchor(element, list);
    scrollPosition.current = {
      top: element.scrollTop,
      firstId,
      anchorKey: anchor.key,
      anchorOffset: anchor.offset,
    };
    if (showOlderActivated.current && !loadingOlder) {
      showOlderActivated.current = false;
      if (!hasOlder) endRef.current?.focus();
    }
  });

  const handleScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    const top = element.scrollTop;
    const previousTop = scrollPosition.current.top;
    scrollPosition.current.top = top;
    const atTop = top <= TOP_THRESHOLD_PX;
    scrolledDown.current = !atTop;
    const list = listRef.current;
    if (list) {
      const anchor = measureAnchor(element, list);
      scrollPosition.current.anchorKey = anchor.key;
      scrollPosition.current.anchorOffset = anchor.offset;
    }
    if (atTop || top < previousTop) {
      setUnseenIds((current) => (current.length === 0 ? current : []));
    }
  };

  const jumpToNew = () => {
    setUnseenIds([]);
    scrolledDown.current = false;
    scrollPosition.current = {
      top: 0,
      firstId,
      anchorKey: undefined,
      anchorOffset: 0,
    };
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
          {displayRows.map((row) => (
            <AgentActivityRow
              key={row.key}
              rowKey={row.key}
              row={row}
              showCaller={showCallers}
              now={now}
              freshCalls={freshCalls}
            />
          ))}
        </ol>
        {hasOlder ? (
          <div className="flex flex-col items-center gap-1 border-t border-border px-3 py-3">
            <Button
              variant="outline"
              aria-disabled={loadingOlder || undefined}
              className="aria-disabled:opacity-50"
              onClick={() => {
                if (loadingOlder) return;
                showOlderActivated.current = true;
                onShowOlder();
              }}
            >
              {t("mcpAgents.activity.showOlder")}
            </Button>
            {olderFailed && (
              <p className="agent-activity-muted text-[12.5px] leading-[18px]">
                {t("mcpAgents.activity.loadOlderFailed")}
              </p>
            )}
          </div>
        ) : showEnd ? (
          <p
            ref={endRef}
            tabIndex={-1}
            className="agent-activity-muted border-t border-border px-3 py-3 text-center text-[12.5px] leading-[18px] outline-none"
          >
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

/** Finds the first row still visible at the top of the box and its offset from the box top. */
function measureAnchor(
  box: HTMLElement,
  list: HTMLOListElement,
): { key: string | undefined; offset: number } {
  const boxTop = box.getBoundingClientRect().top;
  const anchors = list.querySelectorAll<HTMLElement>("[data-activity-anchor]");
  let low = 0;
  let high = anchors.length - 1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const anchor = anchors[middle];
    if (!anchor) break;
    if (anchor.getBoundingClientRect().bottom > boxTop) high = middle - 1;
    else low = middle + 1;
  }
  const anchor = anchors[low];
  if (!anchor) return { key: undefined, offset: 0 };
  return {
    key: anchor.dataset.activityAnchor,
    offset: anchor.getBoundingClientRect().top - boxTop,
  };
}
