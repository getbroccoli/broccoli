import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";

import { t } from "../../copy";
import { Button } from "../button";

export type TableMoreProps = {
  count?: number;
  isLoading: boolean;
  failed: boolean;
  onShowMore: () => void;
};

/** A keyboard fallback and retry at the same place the next rows will appear. */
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
    if (!isLoading && !failed) onShowMore();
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
        onClick={onShowMore}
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
