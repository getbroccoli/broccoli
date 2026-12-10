import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import { StudioDocument, StudioUndoReleaseDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { isAuthorityRefusal } from "./authorityRefusal";

/** What Undo puts back: the live release, its evidence, and the version before it when the read knows it. */
export type UndoValues = {
  releaseId: string;
  evidence: string;
  previous: string | null;
};

/** Puts live back to the version before a release, and reports a lost response so the page waits for it. */
export function useStudioUndo() {
  const [lost, setLost] = useState<object | null>(null);
  const [undo, state] = usePayloadMutation(StudioUndoReleaseDocument, {
    refetch: [StudioDocument],
  });

  const confirm = async ({ releaseId, evidence }: UndoValues): Promise<boolean> => {
    setLost(null);
    try {
      await undo({ variables: { input: { releaseId, evidence, acknowledged: true } } });
      return true;
    } catch (error) {
      if (error instanceof PayloadFailure) return false;
      // Broccoli restarts before it answers: the revert shows on the live release once it is back.
      setLost({ releaseId });
      return true;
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
