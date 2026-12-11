import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import {
  StudioDocument,
  type StudioPublishVersionMutation,
  StudioPublishVersionDocument,
  type StudioQuery,
} from "@/__generated__/graphql";
import { TIME } from "./moment";
import { mutationFailureText } from "./mutationFailureText";

type Overview = NonNullable<StudioQuery["sandboxes"]>;

/** The preview values the card showed: Publish sends these, never what a later read says. */
export type PublishValues = {
  sandboxId: string;
  runId: string;
  buildDigest: string;
  module: string | null;
  version: string;
  menuLabel: string | null;
  time: string;
};

/** What Publish sends for the preview's running version; none without a run and a version. */
export function publishValuesOf({ preview }: Overview): PublishValues | null {
  if (!preview?.runId || !preview.version) return null;
  return {
    sandboxId: preview.sandbox.id,
    runId: preview.runId,
    buildDigest: preview.buildDigest,
    module: preview.module,
    version: preview.version,
    menuLabel: preview.menuLabel ?? null,
    time: TIME.format(new Date(preview.readyAt ?? preview.sandbox.lastUsedAt)),
  };
}

/** Whether Publish reached Broccoli, found the preview changed, or failed. */
export type PublishOutcome = "published" | "changed" | "failed";

type PublishError = NonNullable<
  StudioPublishVersionMutation["sandboxes"]["publishVersion"]["error"]
>;

/** Publishes exactly the preview the owner saw, and reports a lost response so the page waits for its attempt. */
export function useStudioPublish() {
  const [lost, setLost] = useState<object | null>(null);
  const [publish, state] = usePayloadMutation(StudioPublishVersionDocument, {
    refetch: [StudioDocument],
  });

  const confirm = async ({
    sandboxId,
    runId,
    buildDigest,
  }: PublishValues): Promise<PublishOutcome> => {
    setLost(null);
    const input = { sandboxId, runId, buildDigest };
    try {
      await publish({ variables: { input } });
      return "published";
    } catch (error) {
      if (error instanceof PayloadFailure) {
        const failure = error.payloadError as PublishError;
        return failure.__typename === "SandboxPreviewChangedError" ? "changed" : "failed";
      }
      // Broccoli may restart before it answers: the attempt shows once it is back.
      setLost(input);
      return "published";
    }
  };

  return {
    confirm,
    lost,
    pending: state.loading,
    error: mutationFailureText(state),
    reset: state.reset,
  };
}
