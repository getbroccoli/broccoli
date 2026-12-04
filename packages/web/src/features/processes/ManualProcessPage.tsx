import { notFound } from "@tanstack/react-router";
import { evictRecord, usePayloadMutation } from "@broccoli/web-sdk/data";
import { useEffect } from "react";

import { CloseScreenRunDocument, StartScreenRunDocument } from "@/__generated__/graphql";

import { PageView } from "./PageView";

type Props = {
  moduleId: string;
  processKey: string;
  /** The record the run is about, from the address; none runs it about the viewer. */
  recordId: string | null;
};

/**
 * A manual process opened from the menu or its link: starts its screen run, shows its first page
 * and closes the run on leaving, so opening and leaving store nothing.
 */
export function ManualProcessPage({ moduleId, processKey, recordId }: Props) {
  const [start, { data, error, payloadError }] = usePayloadMutation(StartScreenRunDocument);
  const [close] = usePayloadMutation(CloseScreenRunDocument, {
    // A closed run is gone: its page leaves the cache with it.
    update: (cache, { data }) => {
      const closedId = data?.processes.closeScreenRun.closedScreenRunId;
      if (closedId) evictRecord(cache, "ScreenRun", closedId);
    },
  });

  // The screen run lives on the server while this page shows: started on opening, dropped on leaving.
  useEffect(() => {
    let left = false;
    let openedId: string | null = null;
    // One already gone needs nothing more.
    const closeRun = (id: string) =>
      void close({ variables: { input: { id } } }).catch(() => undefined);
    start({ variables: { input: { moduleId, processKey, recordId } } })
      .then(({ screenRun: opened }) => {
        if (!opened) return;
        openedId = opened.id;
        if (left) closeRun(opened.id);
      })
      // A refusal shows through `payloadError` or `error`.
      .catch(() => undefined);
    return () => {
      left = true;
      if (openedId) closeRun(openedId);
    };
  }, [start, close, moduleId, processKey, recordId]);

  // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
  if (payloadError?.__typename === "NotFoundError") throw notFound();
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- Apollo's errors are Error instances typed as ErrorLike.
  if (error && !payloadError) throw error;
  const screenRun = data?.processes.startScreenRun.screenRun;
  if (!screenRun) return null;
  return (
    <PageView
      spec={screenRun.page.specJson}
      ids={{ moduleId, processKey, stepKey: screenRun.page.stepKey }}
    />
  );
}
