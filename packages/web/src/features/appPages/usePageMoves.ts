import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";

import { addressOf, tooManyListedReason, withResult } from "@/features/pageView";

import { forgetRecordReads } from "./cache";
import { savedToastOf } from "./savedToastOf";

/** Moves to the page params address, or to the one a call's `then` addresses with its result. */
export function usePageMoves(cache: Parameters<typeof forgetRecordReads>[0]) {
  const router = useRouter();
  /** Opens the page the params address; false when they address none. */
  const moveTo = (params: Record<string, unknown>, beforeMoving?: () => void) => {
    const address = addressOf(String(params.page), params.params as Record<string, unknown>);
    const tooMany = !address && tooManyListedReason(params.params as Record<string, unknown>);
    if (tooMany) toast.error(tooMany);
    if (address) {
      beforeMoving?.();
      const openedFrom = router.state.location.pathname;
      void router.navigate({ href: address, state: { openedFrom } });
    }
    return address !== null;
  };
  /** Opens the page the call's `then` addresses with its result, toasting first when asked; false when it addresses none. */
  const moveAfter = (resultJson: unknown, then: unknown, options: { toast: boolean }) => {
    const next = (then as { navigate?: Record<string, unknown> } | undefined)?.navigate;
    const params = next && withResult(next.params as Record<string, unknown>, resultJson);
    return (
      next !== undefined &&
      moveTo({ ...next, params }, () => {
        forgetRecordReads(cache);
        if (options.toast) toastSaved(resultJson);
      })
    );
  };
  return { moveTo, moveAfter };
}

/** The result's own message as a toast; a call without one saves quietly. */
export function toastSaved(resultJson: unknown) {
  const message = savedToastOf(resultJson);
  if (message) toast.success(message);
}
