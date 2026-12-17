import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, useTransition } from "react";
import { clearTaskDecisionDrafts } from "@getbroccoli/web-sdk/tasks";

import { markSessionStale } from "@/apollo";
import { sameOriginPath } from "@/lib/sameOriginPath";

/** Tells this browser's other tabs that the session ended, so they discard it and sign in. */
export const SIGN_OUT_CHANNEL = "broccoli-sign-out";

/** Announces the sign-out to this browser's other tabs. */
export function notifySignedOut(): void {
  clearTaskDecisionDrafts();
  const channel = new BroadcastChannel(SIGN_OUT_CHANNEL);
  channel.postMessage("signed out");
  channel.close();
}

/** Counts switches in this page, so each one's visit to Today is told apart from any other. */
let switches = 0;

/**
 * Whether a switch is under way in this page; held outside the hook because opening Today can draw
 * the banner again in another frame, whose own state would let a second request start.
 */
let switching = false;

/**
 * Runs an action that changes the browser identity, then loads the page afresh in every tab, so
 * nothing a page holds for one person shows as the other; `pending` lasts until the page unloads.
 * It opens Today first, so an unsaved edit asks to be discarded before anything changes; keeping
 * the edit cancels the switch for good; one whose action returns false changes nothing. With
 * `stayOnPage` it opens the page it was on instead of Today once the switch is done.
 */
export function useIdentityChange<Args extends unknown[]>(
  action: (...args: Args) => Promise<boolean>,
  channelName: string,
  stayOnPage = false,
) {
  const router = useRouter();
  const [running, startTransition] = useTransition();
  const [leaving, setLeaving] = useState(false);

  const switchNow = (args: Args, returnTo: string) => {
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
      clearTaskDecisionDrafts();
      setLeaving(true);
      const channel = new BroadcastChannel(channelName);
      channel.postMessage("changed");
      channel.close();
      window.location.replace(returnTo);
    });
  };

  const change = (...args: Args) => {
    const visit = `switch-${++switches}`;
    const returnTo = stayOnPage
      ? sameOriginPath(`${window.location.pathname}${window.location.search}`)
      : "/";
    // A kept edit leaves this navigation unsettled, and a later visit to Today carries no hash.
    void router.navigate({ to: "/", hash: visit }).then(() => {
      if (router.state.location.hash === visit) switchNow(args, returnTo);
    });
  };

  return { change, pending: running || leaving };
}

/** Reloads sibling tabs on this origin and freezes requests made from their prior identity. */
export function useReloadOnIdentityChange(channelName: string, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const channel = new BroadcastChannel(channelName);
    channel.onmessage = () => {
      markSessionStale();
      window.location.reload();
    };
    return () => channel.close();
  }, [channelName, enabled]);
}
