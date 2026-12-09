import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import { StartDemoDocument } from "@/__generated__/graphql";
import { useSessionChange } from "@/lib/useSessionChange";

import { startDemoSetup } from "./demoApi";

/**
 * Leaves the import step with the demo company in place of the owner's people, then
 * routing sends the owner on. The browser holding self-hosted setup is signed in as the
 * demo's owner; a signed-in owner keeps their session, but the demo replaces every person
 * they had loaded, so the cache is cleared either way.
 */
export function useStartDemo({
  onFinished,
}: {
  /** Runs after an attempt, with whether the demo started. */
  onFinished?: (started: boolean) => void;
} = {}) {
  const { holdsSetup } = useRouteContext({ from: "__root__" });
  const [startDemoMutation] = usePayloadMutation(StartDemoDocument);
  const [failed, setFailed] = useState(false);
  const [start, starting] = useSessionChange(async () => {
    setFailed(false);
    const started = holdsSetup
      ? await startDemoSetup()
      : await startDemoMutation().then(
          () => true,
          () => false,
        );
    setFailed(!started);
    onFinished?.(started);
    return started;
  });

  return { start, starting, failed };
}
