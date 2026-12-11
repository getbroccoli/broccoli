import { useQuery } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";

import { StudioDocument, type StudioQuery } from "@/__generated__/graphql";

import { isPublishing, shouldReload } from "./publishAttempt";
import { needsPolling } from "./studioCard";
import { useDiscoveryWindow, useStatusPolling } from "./useStatusPolling";

const DISMISSED_KEY = "studio.dismissedAttempt";

/**
 * The Studio read, kept fresh while a publish, undo or preview start is under way.
 * A failed poll keeps the last state and reports it unreachable: Broccoli restarts mid-publish.
 * `lostPublish` is a publish request whose response never came; the page waits 30 s for its attempt to appear.
 */
export function useStudioPolling(lostPublish: object | null = null) {
  const { data, previousData, error, refetch, startPolling, stopPolling } = useQuery(
    StudioDocument,
    {
      fetchPolicy: "cache-and-network",
    },
  );
  const shown = data ?? previousData;
  const overview = shown?.sandboxes;
  const attempt = overview?.lastPublishAttempt ?? null;

  const discovering = useDiscoveryWindow(isPublishing(attempt) ? null : lostPublish);
  useStatusPolling(
    (overview ? needsPolling(overview) : false) || discovering,
    startPolling,
    stopPolling,
  );
  useReloadWhenDone(attempt);

  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISSED_KEY));
  const dismiss = (attemptId: string) => {
    sessionStorage.setItem(DISMISSED_KEY, attemptId);
    setDismissed(attemptId);
  };
  return {
    data: shown,
    dismissedAttemptId: dismissed,
    dismiss,
    error,
    refetch,
    unreachable: Boolean(error) && isPublishing(attempt),
  };
}

/** Reloads once when the publish or undo this page watched finishes: menus and pages changed. */
function useReloadWhenDone(attempt: NonNullable<StudioQuery["sandboxes"]>["lastPublishAttempt"]) {
  const watched = useRef(attempt);
  useEffect(() => {
    if (shouldReload(watched.current, attempt)) window.location.reload();
    watched.current = attempt;
  }, [attempt]);
}
