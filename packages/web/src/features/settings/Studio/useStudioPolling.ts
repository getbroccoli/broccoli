import { useQuery } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";

import { ModuleMenuDocument, StudioDocument, type StudioQuery } from "@/__generated__/graphql";
import { useRefetchQueries } from "@/apollo";

import { type LiveRelease, liveReleaseChanged } from "./liveRelease";
import { isPublishing, shouldReload } from "./publishAttempt";
import { needsPolling } from "./studioCard";
import { useDiscoveryWindow, useStatusPolling } from "./useStatusPolling";

const DISMISSED_KEY = "studio.dismissedAttempt";
const PUBLISH_DISCOVERY_MS = 5 * 60_000;
/** Live's release when this tab first opened Studio, kept across page loads. */
const STARTED_WITH_KEY = "studio.liveRelease";

/**
 * The Studio read, kept fresh while a publish, undo or preview start is under way.
 * A failed poll keeps the last state and reports it unreachable: Broccoli restarts mid-publish.
 */
export function useStudioPolling(lostUndo: object | null) {
  const { data, previousData, error, refetch, startPolling, stopPolling } = useQuery(
    StudioDocument,
    {
      // Sandboxes start and stop on the server with no history line.
      fetchPolicy: "cache-and-network",
    },
  );
  const shown = data ?? previousData;
  const overview = shown?.sandboxes;
  const attempt = overview?.lastPublishAttempt ?? null;
  const attemptId = attempt?.id ?? null;
  const [publishRequest, setPublishRequest] = useState<{ previousAttemptId: string | null } | null>(
    null,
  );
  const findingPublish = useDiscoveryWindow(publishRequest, PUBLISH_DISCOVERY_MS);
  const publishRequested = findingPublish && publishRequest?.previousAttemptId === attemptId;
  if (publishRequest && !publishRequested) setPublishRequest(null);

  const discoveringUndo = useDiscoveryWindow(isPublishing(attempt) ? null : lostUndo);
  useStatusPolling(
    publishRequested || discoveringUndo || (overview ? needsPolling(overview) : false),
    startPolling,
    stopPolling,
  );
  useReloadWhenDone(attempt, publishRequested);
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
    beginPublish: () => setPublishRequest({ previousAttemptId: attemptId }),
    cancelPublish: () => setPublishRequest(null),
    publishRequested,
    unreachable: Boolean(error) && isPublishing(attempt),
  };
}

/**
 * Reads the menu again when Studio meets a live release this tab did not start from, such as a
 * publish that finished while the owner was not on Studio.
 */
function useMenuWhenLiveChanges(overview: NonNullable<StudioQuery["sandboxes"]> | undefined) {
  const refetchQueries = useRefetchQueries();
  useEffect(() => {
    if (!overview) return;
    const live = overview.activeRelease ?? null;
    const startedWith = readStartedWith();
    if (startedWith === undefined) {
      rememberStartedWith(live);
      return;
    }
    if (!liveReleaseChanged(startedWith, live)) return;
    rememberStartedWith(live);
    void refetchQueries({
      include: [ModuleMenuDocument],
      onQueryUpdated: (query) => query.options.fetchPolicy !== "standby",
    }).catch((error: unknown) => {
      console.error(
        "ModuleMenu failed to refresh after a live release changed",
        error instanceof Error ? error.name : typeof error,
      );
    });
  }, [overview, refetchQueries]);
}

/** The release this tab's Studio started from; undefined before its first read in this tab. */
function readStartedWith(): LiveRelease | undefined {
  const stored = sessionStorage.getItem(STARTED_WITH_KEY);
  return stored === null ? undefined : (JSON.parse(stored) as LiveRelease);
}

function rememberStartedWith(release: LiveRelease): void {
  sessionStorage.setItem(STARTED_WITH_KEY, JSON.stringify(release));
}

/** Reloads once when the publish or undo this page watched finishes: menus and pages changed. */
function useReloadWhenDone(
  attempt: NonNullable<StudioQuery["sandboxes"]>["lastPublishAttempt"],
  publishRequested: boolean,
) {
  const watched = useRef({ attempt, publishRequested });
  useEffect(() => {
    const previous = watched.current;
    const publishedBetweenPolls =
      previous.publishRequested &&
      attempt?.outcome === "PUBLISHED" &&
      previous.attempt?.id !== attempt.id;
    if (publishedBetweenPolls || shouldReload(previous.attempt, attempt)) window.location.reload();
    watched.current = { attempt, publishRequested };
  }, [attempt, publishRequested]);
}
