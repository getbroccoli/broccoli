import { useRouterState } from "@tanstack/react-router";

import { t } from "@/i18n";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

/**
 * A thin bar along the window's top while the next page loads. The page before it stays in place and
 * usable until the next one is ready.
 */
export function NavigationProgress() {
  const opening = useRouterState({
    select: ({ location, resolvedLocation }) =>
      resolvedLocation !== undefined && location.pathname !== resolvedLocation.pathname,
  });
  const shown = useDebouncedValue(opening, SHOWN_AFTER_MS) && opening;

  return (
    <>
      {/* An open panel hides from screen readers whatever has no `aria-live`. */}
      <p role="status" aria-live="polite" className="sr-only">
        {shown && t("shell.pageLoading")}
      </p>
      {shown && (
        // Above an open panel, which fills a phone's screen.
        <div
          aria-hidden
          className="fixed inset-x-0 top-0 z-60 h-0.5 animate-in bg-brand motion-safe:slide-in-from-left motion-safe:duration-10000 motion-safe:ease-[cubic-bezier(0,0.6,0.2,1)] motion-reduce:fade-in"
        />
      )}
    </>
  );
}

/** A page that opens sooner shows no bar, which would only flash. */
const SHOWN_AFTER_MS = 300;
