import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import {
  PublishProcessDocument,
  RequestsDocument,
  SaveProcessDraftDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type BuilderProcess, draftOf } from "../processDraft";

/** The draft on screen, and saving and publishing it. */
export function useProcessDraft(process: BuilderProcess) {
  const [saved, setSaved] = useState(() => draftOf(process));
  const [draft, setDraft] = useState(saved);
  const [saveDraft, saving] = usePayloadMutation(SaveProcessDraftDocument);
  const [publishDraft, publishing] = usePayloadMutation(PublishProcessDocument, {
    refetch: REQUESTS,
  });
  const processKey = process.key;
  const isUnsaved = draft !== saved;

  const save = async (): Promise<boolean> => {
    publishing.reset();
    const { definition, ...naming } = draft;
    const input = { processKey, ...naming, definitionJson: definition };
    const payload = await saveDraft({ variables: { input } }).catch(() => undefined);
    if (!payload?.process) return false;
    // What was typed while it saved stays unsaved.
    setSaved(draft);
    return true;
  };
  const publish = async (): Promise<boolean> => {
    if (isUnsaved && !(await save())) return false;
    const input = { processKey };
    const payload = await publishDraft({ variables: { input } }).catch(() => undefined);
    return Boolean(payload?.process);
  };

  return {
    draft,
    setDraft,
    isUnsaved,
    isBusy: saving.loading || publishing.loading,
    failure: saveFailure(saving) ?? publishFailure(publishing),
    save,
    publish,
    /** Shows the process as the server has it now. */
    startOver: (current: BuilderProcess) => {
      const next = draftOf(current);
      setSaved(next);
      setDraft(next);
    },
  };
}

/** The menu shows Requests once a form can be sent. */
const REQUESTS = [RequestsDocument];

type Outcome = {
  error?: unknown;
  payloadError?: { __typename: string; message: string } | null;
};

function saveFailure({ payloadError, error }: Outcome): string | null {
  return payloadError?.message ?? (error ? t("processBuilder.saveFailed") : null);
}

function publishFailure(outcome: Outcome): string | null {
  return outcome.payloadError?.__typename === "InvalidInputError"
    ? t("processBuilder.publishRefused")
    : saveFailure(outcome);
}
