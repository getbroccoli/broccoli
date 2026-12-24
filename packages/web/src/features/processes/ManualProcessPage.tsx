import { useFragment } from "@apollo/client/react";
import { Link, Navigate, notFound, useNavigate } from "@tanstack/react-router";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useEffect, useRef, useState } from "react";

import {
  CloseScreenRunDocument,
  ManualProcessPage_ScreenRunFragmentDoc,
  ResumeScreenRunDocument,
  StartScreenRunDocument,
  SubmitScreenRunResultDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { evictScreenRun, retainScreenRun } from "./cache";
import { PageView } from "@/features/pageView";

type Props = {
  moduleId: string;
  processKey: string;
  /** The record the run is about, from the address; none runs it about the viewer. */
  recordId: string | null;
  /** The viewer's run to go on with, from the address once a page went to someone else; none starts one. */
  runId: string | null;
};

/**
 * A manual process opened from the menu or its link: starts its screen run, or resumes the run the
 * address names, shows the page of its open visit, gives that visit the page's result to reach the
 * next, and closes the run on leaving, so opening, moving between pages and leaving store nothing.
 * A page that goes to the viewer as a task opens there; one that goes to someone else leaves the
 * run's id in the address, which shows that it waits and resumes it once it comes back.
 */
export function ManualProcessPage({ moduleId, processKey, recordId, runId }: Props) {
  const cache = useCache();
  const navigate = useNavigate();
  const [start, started] = usePayloadMutation(StartScreenRunDocument, {
    update: (cache, { data }) => {
      const openedId = data?.processes.startScreenRun.screenRun?.id;
      if (openedId) retainScreenRun(cache, openedId);
    },
  });
  const [resume, resumed] = usePayloadMutation(ResumeScreenRunDocument, {
    update: (cache, { data }) => {
      const openedId = data?.processes.resumeScreenRun.screenRun?.id;
      if (openedId) retainScreenRun(cache, openedId);
    },
  });
  // Whether a run that ended without the viewer's task waits for someone else, asked once it ends.
  const [checkEnded] = usePayloadMutation(ResumeScreenRunDocument);
  // One result at a time: a row's click is no control the fieldset disables.
  const submitting = useRef(false);
  // The run a result ended, which the server already dropped.
  const endedId = useRef<string | null>(null);
  // The run the page left, which a late response must not bring back.
  const leftId = useRef<string | null>(null);
  const [submit, submitted] = usePayloadMutation(SubmitScreenRunResultDocument, {
    // A response that comes after the page left would write its run back: it goes again.
    update: (cache, { data }) => {
      const movedId = data?.processes.submitScreenRunResult.screenRun?.id;
      if (movedId && movedId === leftId.current) evictScreenRun(cache, movedId);
    },
  });
  const [close] = usePayloadMutation(CloseScreenRunDocument);
  const opening = runId
    ? resumed.data?.processes.resumeScreenRun
    : started.data?.processes.startScreenRun;
  const screenRunId = opening?.screenRun?.id;
  // The open visit's page, as the latest start or result wrote it to the cache.
  const { data: screenRun, complete } = useFragment({
    fragment: ManualProcessPage_ScreenRunFragmentDoc,
    from: { __typename: "ScreenRun", id: screenRunId ?? "" },
  });

  // One request per opening: React's development replay of the effect shares the first one's.
  const request = useRef<SharedOpening | null>(null);
  // The screen run lives on the server while this page shows: started on opening, dropped on leaving.
  useEffect(() => {
    // Its page leaves the cache even when the server no longer has the run, as after a day idle.
    const closeRun = (id: string) => {
      leftId.current = id;
      evictScreenRun(cache, id);
      if (id !== endedId.current)
        void close({ variables: { input: { id } } }).catch(() => undefined);
    };
    const key = JSON.stringify([moduleId, processKey, recordId, runId]);
    if (request.current?.key !== key) {
      const shared: SharedOpening = { key, holders: 0, openedId: null };
      const opened = runId
        ? resume({ variables: { input: { id: runId, moduleId, processKey } } })
        : start({ variables: { input: { moduleId, processKey, recordId } } });
      opened
        .then(({ screenRun }) => {
          if (!screenRun) return;
          shared.openedId = screenRun.id;
          if (shared.holders === 0) closeRun(screenRun.id);
        })
        // A refusal shows through `payloadError` or `error`.
        .catch(() => undefined);
      request.current = shared;
    }
    const shared = request.current;
    shared.holders += 1;
    return () => {
      shared.holders -= 1;
      if (shared.holders === 0 && shared.openedId) closeRun(shared.openedId);
    };
  }, [cache, start, resume, close, moduleId, processKey, recordId, runId]);

  // The run's end, from its start (a first page for someone) or a result; its page goes on as the viewer's task.
  // A resumed run that waits or ended shows so below; only a started one hands off at once.
  const startedEnd = runId || opening?.screenRun ? null : opening;
  const ended = submitted.data?.processes.submitScreenRunResult ?? startedEnd;
  const endedRunId = ended && "endedScreenRunId" in ended ? ended.endedScreenRunId : null;
  const handedToViewer = ended?.nextTaskId ?? (runId ? opening?.nextTaskId : null) ?? null;
  const [waitsElsewhere, setWaitsElsewhere] = useState(false);
  useEffect(() => {
    if (!endedRunId || handedToViewer) return;
    // A person who left meanwhile stays where they went.
    let left = false;
    // A run waiting for someone else keeps its id in the address, to come back to; one that finished goes home.
    void checkEnded({ variables: { input: { id: endedRunId, moduleId, processKey } } })
      .then(({ waiting, screenRun }) => {
        if (left) return;
        // Answered and back with the viewer already: its page opens again from the address.
        if (screenRun) return navigate({ to: ".", search: { run: endedRunId }, replace: true });
        if (!waiting) return navigate({ to: "/" });
        setWaitsElsewhere(true);
        return navigate({ to: ".", search: { run: endedRunId }, replace: true });
      })
      .catch(() => (left ? undefined : navigate({ to: "/" })));
    return () => {
      left = true;
    };
  }, [endedRunId, handedToViewer, checkEnded, navigate, moduleId, processKey]);

  const opened = runId ? resumed : started;
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
  if (opened.payloadError?.__typename === "NotFoundError") throw notFound();
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- Apollo's errors are Error instances typed as ErrorLike.
  if (opened.error && !opened.payloadError) throw opened.error;
  // Navigating as the page draws, not when the response comes, so a person who left stays where they went.
  // Replacing the process's address, so Back does not start it again.
  if (handedToViewer)
    return <Navigate to="/tasks/$taskId/page" params={{ taskId: handedToViewer }} replace />;
  const resumedRun = runId ? resumed.data?.processes.resumeScreenRun : null;
  // Nobody to take the first step, or the run's save still going: neither opens a page.
  const refusal = opened.payloadError?.__typename;
  const blocked = refusal === "ConflictError" || refusal === "UnavailableError";
  if (blocked || waitsElsewhere || resumedRun?.waiting || resumedRun?.endedScreenRunId) {
    const status =
      refusal === "ConflictError"
        ? t("processes.run.nobody")
        : refusal === "UnavailableError"
          ? t(runId ? "processes.page.saving" : "processes.page.busy")
          : resumedRun?.endedScreenRunId
            ? t("processes.run.ended")
            : t("processes.run.waiting");
    return (
      <div className="flex flex-col gap-3">
        <p role="status">{status}</p>
        <Link to="/" className="text-sm font-medium underline">
          {t("processes.run.home")}
        </Link>
      </div>
    );
  }
  // A result that ended the run: the effect above decides where it goes.
  if (endedRunId) return null;
  if (!screenRunId || !complete) return null;
  const { page } = screenRun;

  const giveResult = (result: string, state: unknown) => {
    if (submitting.current) return;
    submitting.current = true;
    void submit({
      variables: { input: { screenRunId, visit: page.visit, result, stateJson: state } },
    })
      .then((moved) => (endedId.current = moved.endedScreenRunId ?? null))
      // A failure shows through `payloadError` or `error`.
      .catch(() => undefined)
      .finally(() => (submitting.current = false));
  };
  const failed = submitted.error ?? submitted.payloadError;
  // A run gone (idle for a day, or the server restarted) or a visit it cannot move on from (already
  // answered, as when a response was lost, or at its limits) needs a fresh run, not another press.
  const runCannotGoOn =
    submitted.payloadError?.__typename === "NotFoundError" ||
    submitted.payloadError?.__typename === "ConflictError";
  // Refused values fail again as they are: the person changes them, not just presses again.
  const refused = submitted.payloadError?.__typename === "InvalidInputError";
  // Too many of the person's saves still going: the same press works once they finish.
  const busy = submitted.payloadError?.__typename === "UnavailableError";
  const failure = runCannotGoOn
    ? t("processes.page.startAgain")
    : refused
      ? t("processes.page.resultRefused")
      : busy
        ? t("processes.page.busy")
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
        actions={{ kind: "process", onResult: giveResult }}
        ids={{ moduleId, processKey, stepKey: page.stepKey }}
      />
    </fieldset>
  );
}

/** The start or resume one opening sent, with the effects that hold it and the run it opened. */
type SharedOpening = { key: string; holders: number; openedId: string | null };
