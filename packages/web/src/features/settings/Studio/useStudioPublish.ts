import { CombinedGraphQLErrors } from "@apollo/client";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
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

/** A reply Broccoli gave decides; a lost one may be the restart, so Studio looks for the attempt. */
export function publishOutcomeOf(error: unknown): PublishOutcome {
  if (error instanceof PayloadFailure) {
    const failure = error.payloadError as PublishError;
    return failure.__typename === "SandboxPreviewChangedError" ? "changed" : "failed";
  }
  return CombinedGraphQLErrors.is(error) ? "failed" : "published";
}

/** Publishes exactly the preview the owner saw, leaving Studio to check for the attempt. */
export function useStudioPublish() {
  const [publish, state] = usePayloadMutation(StudioPublishVersionDocument);

  const confirm = async ({
    sandboxId,
    runId,
    buildDigest,
  }: PublishValues): Promise<PublishOutcome> => {
    const input = { sandboxId, runId, buildDigest };
    try {
      await publish({ variables: { input } });
      return "published";
    } catch (error) {
      return publishOutcomeOf(error);
    }
  };

  return {
    confirm,
    pending: state.loading,
    error: mutationFailureText(state),
    reset: state.reset,
  };
}
