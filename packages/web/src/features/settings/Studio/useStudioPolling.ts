// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- Reading the menu again needs refetchQueries, which the cache alone cannot do.
import { useApolloClient, useQuery } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";

import {
  AppMenuDocument,
  ManualProcessesDocument,
  StudioDocument,
  type StudioQuery,
} from "@/__generated__/graphql";

import { type LiveRelease, liveReleaseChanged } from "./liveRelease";
import { isPublishing, needsPolling, shouldReload } from "./studioCard";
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
  useMenuWhenLiveChanges(overview);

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

/**
 * Reads the menu again when Studio meets a live release this tab did not start from, such as a
 * publish that finished while the owner was elsewhere on this page.
 */
function useMenuWhenLiveChanges(overview: NonNullable<StudioQuery["sandboxes"]> | undefined) {
  const apolloClient = useApolloClient();
  // Undefined until Studio's first read, which is the release this tab started from.
  const startedWith = useRef<LiveRelease | undefined>(undefined);
  useEffect(() => {
    if (!overview) return;
    const live = overview.activeRelease ?? null;
    if (startedWith.current === undefined) {
      startedWith.current = live;
      return;
    }
    if (!liveReleaseChanged(startedWith.current, live)) return;
    startedWith.current = live;
    void apolloClient.refetchQueries({
      include: [AppMenuDocument, ManualProcessesDocument],
      onQueryUpdated: (query) => query.options.fetchPolicy !== "standby",
    });
  }, [overview, apolloClient]);
}

/** Reloads once when the publish or undo this page watched finishes: menus and pages changed. */
function useReloadWhenDone(attempt: NonNullable<StudioQuery["sandboxes"]>["lastPublishAttempt"]) {
  const watched = useRef(attempt);
  useEffect(() => {
    if (shouldReload(watched.current, attempt)) window.location.reload();
    watched.current = attempt;
  }, [attempt]);
}
