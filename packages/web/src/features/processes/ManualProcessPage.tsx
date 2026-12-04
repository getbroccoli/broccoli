import { useFragment } from "@apollo/client/react";
import { notFound, useNavigate } from "@tanstack/react-router";
import { usePayloadMutation } from "@broccoli/web-sdk/data";
import { useEffect } from "react";

import {
  CloseScreenRunDocument,
  ManualProcessPage_ScreenRunFragmentDoc,
  StartScreenRunDocument,
  SubmitScreenRunResultDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { evictScreenRun } from "./cache";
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
  const navigate = useNavigate();
  const [start, started] = usePayloadMutation(StartScreenRunDocument);
  const [submit, submitted] = usePayloadMutation(SubmitScreenRunResultDocument);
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
  if (!screenRunId || !complete) return null;
  const { page } = screenRun;

  const giveResult = (result: string, state: unknown) =>
    void submit({
      variables: { input: { screenRunId, visit: page.visit, result, stateJson: state } },
    })
      .then(({ endedScreenRunId }) => {
        if (endedScreenRunId) void navigate({ to: "/" });
      })
      // A failure shows through `payloadError` or `error`.
      .catch(() => undefined);
  const failed = submitted.error ?? submitted.payloadError;
  return (
    // Disabled while a result is on its way, so a second press cannot answer the same visit.
    <fieldset disabled={submitted.loading} className="flex min-w-0 flex-col gap-4">
      {/* The page stays as it was, so pressing again tries again. */}
      {failed && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
        >
          {t("processes.page.resultFailed")}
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
