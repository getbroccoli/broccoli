import { notFound } from "@tanstack/react-router";
import { usePayloadMutation } from "@broccoli/web-sdk/data";
import { useEffect, useState } from "react";

import {
  CloseScreenRunDocument,
  StartScreenRunDocument,
  type StartScreenRunMutation,
} from "@/__generated__/graphql";

import { PageView } from "./PageView";

type ScreenRun = NonNullable<StartScreenRunMutation["processes"]["startScreenRun"]["screenRun"]>;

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
  const [start, { error, payloadError }] = usePayloadMutation(StartScreenRunDocument);
  const [close] = usePayloadMutation(CloseScreenRunDocument);
  const [screenRun, setScreenRun] = useState<ScreenRun | null>(null);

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
        else setScreenRun(opened);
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
  if (!screenRun) return null;
  return (
    <PageView
      spec={screenRun.page.specJson}
      ids={{ moduleId, processKey, stepKey: screenRun.page.stepKey }}
    />
  );
}
