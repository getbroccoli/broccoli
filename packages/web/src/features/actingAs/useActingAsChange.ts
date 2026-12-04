import { useRouter } from "@tanstack/react-router";
import { useState, useTransition } from "react";

import { ACTING_AS_CHANNEL } from "./useReloadWhenActingChanges";

/** Counts switches in this page, so each one's visit to Today is told apart from any other. */
let switches = 0;

/**
 * Whether a switch is under way in this page; held outside the hook because opening Today can draw
 * the banner again in another frame, whose own state would let a second request start.
 */
let switching = false;

/**
 * Runs an action that changes whom the session acts as, then loads Today afresh in every tab, so
 * nothing a page holds for one person shows as the other; `pending` lasts until the page unloads.
 * It opens Today first, so an unsaved edit asks to be discarded before anything changes; keeping
 * the edit cancels the switch for good; one whose action returns false changes nothing.
 */
export function useActingAsChange<Args extends unknown[]>(
  action: (...args: Args) => Promise<boolean>,
) {
  const router = useRouter();
  const [running, startTransition] = useTransition();
  const [leaving, setLeaving] = useState(false);

  const switchNow = (args: Args) => {
    if (switching) return;
    switching = true;
    startTransition(async () => {
      let changed = false;
      try {
        changed = await action(...args);
      } finally {
        // A switch that went through stays under way until the page reloads.
        if (!changed) switching = false;
      }
      if (!changed) return;
      setLeaving(true);
      new BroadcastChannel(ACTING_AS_CHANNEL).postMessage("changed");
      window.location.replace("/");
    });
  };

  const change = (...args: Args) => {
    const visit = `switch-${++switches}`;
    // A kept edit leaves this navigation unsettled, and a later visit to Today carries no hash.
    void router.navigate({ to: "/", hash: visit }).then(() => {
      if (router.state.location.hash === visit) switchNow(args);
    });
  };

  return { change, pending: running || leaving };
}
