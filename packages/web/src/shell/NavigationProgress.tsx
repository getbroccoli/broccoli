import { useRouterState } from "@tanstack/react-router";

/**
 * A thin bar along the window's top while the next page loads, after a moment, so a page that opens
 * at once shows none. The page before it stays in place and usable until the next one is ready.
 */
export function NavigationProgress() {
  const opening = useRouterState({
    select: ({ location, resolvedLocation }) =>
      resolvedLocation !== undefined && location.pathname !== resolvedLocation.pathname,
  });

  if (!opening) return null;
  return (
    <div
      aria-hidden
      className="fixed inset-x-0 top-0 z-50 h-0.5 animate-in bg-primary fill-mode-both delay-300 motion-safe:slide-in-from-left motion-safe:duration-10000 motion-safe:ease-[cubic-bezier(0,0.6,0.2,1)] motion-reduce:fade-in"
    />
  );
}
