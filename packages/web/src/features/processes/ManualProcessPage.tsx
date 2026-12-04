import { useFragment } from "@apollo/client/react";
import { Navigate, notFound } from "@tanstack/react-router";
import { usePayloadMutation } from "@broccoli/web-sdk/data";
import { useEffect, useRef } from "react";

import {
  CloseScreenRunDocument,
  ManualProcessPage_ScreenRunFragmentDoc,
  StartScreenRunDocument,
  SubmitScreenRunResultDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { evictScreenRun, retainScreenRun } from "./cache";
import { PageView } from "./PageView";

type Props = {
  moduleId: string;
  processKey: string;
  /** The record the run is about, from the address; none runs it about the viewer. */
  recordId: string | null;
};

/**
 * A manual process opened from the menu or its link: starts its screen run, shows the page of its
 * open visit, gives that visit the page's result to reach the next, and closes the run on leaving,
 * so opening, moving between pages and leaving store nothing.
 */
export function ManualProcessPage({ moduleId, processKey, recordId }: Props) {
  const [start, started] = usePayloadMutation(StartScreenRunDocument, {
    update: (cache, { data }) => {
      const openedId = data?.processes.startScreenRun.screenRun?.id;
      if (openedId) retainScreenRun(cache, openedId);
    },
  });
  const [submit, submitted] = usePayloadMutation(SubmitScreenRunResultDocument, {
    // A run its result ended is gone, as a closed one is.
    update: (cache, { data }) => {
      const endedId = data?.processes.submitScreenRunResult.endedScreenRunId;
      if (endedId) evictScreenRun(cache, endedId);
    },
  });
  // One result at a time: a row's click is no control the fieldset disables.
  const submitting = useRef(false);
  const [close] = usePayloadMutation(CloseScreenRunDocument, {
    // A closed run is gone: its page leaves the cache with it.
    update: (cache, { data }) => {
      const closedId = data?.processes.closeScreenRun.closedScreenRunId;
      if (closedId) evictScreenRun(cache, closedId);
    },
  });
  const screenRunId = started.data?.processes.startScreenRun.screenRun?.id;
  // The open visit's page, as the latest start or result wrote it to the cache.
  const { data: screenRun, complete } = useFragment({
    fragment: ManualProcessPage_ScreenRunFragmentDoc,
    from: { __typename: "ScreenRun", id: screenRunId ?? "" },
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
  if (started.payloadError?.__typename === "NotFoundError") throw notFound();
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- Apollo's errors are Error instances typed as ErrorLike.
  if (started.error && !started.payloadError) throw started.error;
  // A run dropped after a day idle is as gone as one never opened.
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
  if (submitted.payloadError?.__typename === "NotFoundError") throw notFound();
  // Navigating as the page draws, not when the response comes, so a person who left stays where they went.
  if (submitted.data?.processes.submitScreenRunResult.endedScreenRunId) return <Navigate to="/" />;
  if (!screenRunId || !complete) return null;
  const { page } = screenRun;

  const giveResult = (result: string, state: unknown) => {
    if (submitting.current) return;
    submitting.current = true;
    void submit({
      variables: { input: { screenRunId, visit: page.visit, result, stateJson: state } },
    })
      // A failure shows through `payloadError` or `error`.
      .catch(() => undefined)
      .finally(() => (submitting.current = false));
  };
  const failed = submitted.error ?? submitted.payloadError;
  // A visit already answered, as when a response was lost, cannot be answered again: only a fresh run moves on.
  const failure =
    submitted.payloadError?.__typename === "ConflictError"
      ? t("processes.page.outOfDate")
      : t("processes.page.resultFailed");
  return (
    // Disabled while a result is on its way, so a second press cannot answer the same visit.
    <fieldset disabled={submitted.loading} className="flex min-w-0 flex-col gap-4">
      {/* The page stays as it was, so pressing again tries again when the request failed. */}
      {failed && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
        >
          {failure}
        </p>
      )}
      <PageView
        key={page.visit}
        spec={page.specJson}
        state={page.stateJson}
        focusHeading={page.visit > 1}
        onResult={giveResult}
        ids={{ moduleId, processKey, stepKey: page.stepKey }}
      />
    </fieldset>
  );
}
