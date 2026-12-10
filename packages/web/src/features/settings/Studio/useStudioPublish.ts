import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import {
  StudioDocument,
  type StudioPublishVersionMutation,
  StudioPublishVersionDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { isAuthorityRefusal } from "./authorityRefusal";

/** The preview values the card showed: Publish sends these, never what a later read says. */
export type PublishValues = {
  sandboxId: string;
  runId: string;
  buildDigest: string;
  version: string;
  time: string;
};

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

  return { confirm, lost, pending: state.loading, error: failureText(state), reset: state.reset };
}

function failureText(state: {
  payloadError: { message: string } | null;
  error: Error | undefined;
}): string | null {
  if (isAuthorityRefusal(state.error)) return t("studio.ownerOnly");
  if (state.payloadError) return state.payloadError.message;
  return state.error ? t("studio.actionFailed") : null;
}
