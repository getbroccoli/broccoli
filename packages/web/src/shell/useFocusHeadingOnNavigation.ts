import { useRouter } from "@tanstack/react-router";
import { useEffect, type RefObject } from "react";

const OPEN_OVERLAY = '[role="dialog"][data-open], [role="alertdialog"][data-open]';

/**
 * After a client-side navigation, moves focus to the new page's `h1`, so screen readers
 * announce the destination and keyboard users continue from the top of the page. The
 * first page load keeps the browser's default focus.
 */
export function useFocusHeadingOnNavigation(container: RefObject<HTMLElement | null>): void {
  const router = useRouter();

  useEffect(() => {
    let waiting: MutationObserver | undefined;
    const unsubscribe = router.subscribe("onRendered", ({ fromLocation, pathChanged }) => {
      waiting?.disconnect();
      const main = container.current;
      if (!fromLocation || !pathChanged || !main) {
        return;
      }
      // A tab that opens a page of its own keeps focus, so the arrow keys go on along the tabs.
      if (document.activeElement?.matches('[role="tab"]')) {
        return;
      }
      const focusHeading = () => {
        // A record opened over the page keeps focus inside it.
        if (document.querySelector(OPEN_OVERLAY)) return true;
        const heading = main.querySelector("h1");
        heading?.focus({ preventScroll: true });
        return heading !== null;
      };
      if (focusHeading()) {
        return;
      }
      // A page that reads its title first, such as a manual process's, shows its heading later,
      // unless the person has moved focus on in the meantime.
      const focusedAtNavigation = document.activeElement;
      waiting = new MutationObserver(() => {
        if (document.activeElement !== focusedAtNavigation || focusHeading()) waiting?.disconnect();
      });
      waiting.observe(main, { childList: true, subtree: true });
    });
    return () => {
      unsubscribe();
      waiting?.disconnect();
    };
  }, [router, container]);
}
