import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";

import { t } from "../../copy";
import { Button } from "../button";
import { endsPage } from "./usePageFit";

export type TableMoreProps = {
  count?: number;
  isLoading: boolean;
  failed: boolean;
  onShowMore: () => void;
};

/** Loads the next rows as it scrolls into view at the end of a page, or on a click; also retries a failed load. */
export function TableMore({ count, isLoading, failed, onShowMore }: TableMoreProps) {
  const marker = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const button = marker.current;
    return () => {
      if (button?.contains(document.activeElement)) {
        button.closest("section")?.focus({ preventScroll: true });
      }
    };
  }, []);
  const load = useEffectEvent(() => {
    // New rows would push the button away from under the keyboard.
    if (marker.current?.contains(document.activeElement)) return;
    const list = marker.current?.closest("section");
    if (!isLoading && !failed && (!list || endsPage(list))) onShowMore();
  });
  useEffect(() => {
    if (isLoading || failed || !marker.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) load();
      },
      { rootMargin: "0px 0px 200px", scrollMargin: "0px 0px 200px" },
    );
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [isLoading, failed]);
  return (
    <div ref={marker} aria-live="polite">
      {failed && (
        <span className="px-3 text-sm text-muted-foreground">{t("table.loadFailed")}</span>
      )}
      <Button
        variant="ghost"
        size="sm"
        disabled={isLoading}
        focusableWhenDisabled
        onClick={({ currentTarget }) => {
          focusLastRow(currentTarget);
          onShowMore();
        }}
        className="text-muted-foreground"
      >
        {isLoading
          ? t("table.loadingMore")
          : failed
            ? t("table.groupRetry")
            : count === undefined
              ? t("table.loadMore")
              : t("table.showMore", { count: String(count) })}
      </Button>
    </div>
  );
}

/** Loaded rows push the button away, so its focus goes to the last row: they follow it. */
function focusLastRow(button: HTMLElement) {
  const rows = button.closest("section")?.querySelectorAll<HTMLElement>("tbody tr, li") ?? [];
  // Exactly before the button: a group's button stands in a row of its own.
  const last = [...rows].findLast(
    (row) => row.compareDocumentPosition(button) === Node.DOCUMENT_POSITION_FOLLOWING,
  );
  if (!last) return;
  last.tabIndex = -1;
  last.focus();
}
