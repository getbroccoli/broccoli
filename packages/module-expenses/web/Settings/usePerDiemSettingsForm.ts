import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import {
  PerDiemSettingsDocument,
  type PerDiemSettingsInput,
  type PerDiemSettingsQuery,
  SavePerDiemSettingsDocument,
} from "../__generated__/graphql";
import { saveFailureText } from "../expenseText";

import { perDiemSettingsInput } from "./perDiemValues";

type Settings = PerDiemSettingsQuery["perDiemSettings"];

/**
 * Edits part of the per diem settings: holds the typed draft, saves the parsed changes over the
 * current settings, and says what went wrong. `changes` returns null when the draft is invalid.
 */
export function usePerDiemSettingsForm<Draft>(
  settings: Settings,
  savedText: string,
  changes: (draft: Draft) => Partial<PerDiemSettingsInput> | null,
) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [save, { loading, error, payloadError, reset }] = usePayloadMutation(
    SavePerDiemSettingsDocument,
    {
      // The settings have no id, so the payload cannot update the cached query.
      refetch: [PerDiemSettingsDocument],
    },
  );

  const cancel = () => {
    setDraft(null);
    setInvalid(false);
    reset();
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const changed = draft === null ? null : changes(draft);
    if (!changed) {
      setInvalid(true);
      return;
    }
    try {
      await save({ variables: { input: { ...perDiemSettingsInput(settings), ...changed } } });
      cancel();
      toast(savedText);
    } catch {
      // The form shows the failure.
    }
  };

  return {
    draft,
    setDraft,
    invalid,
    saving: loading,
    failure: saveFailureText(payloadError) ?? error?.message,
    cancel,
    submit,
  };
}
