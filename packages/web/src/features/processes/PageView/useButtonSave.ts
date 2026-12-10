import { use, useState } from "react";

import {
  NO_FIELD_ERRORS,
  PageCall,
  type PageFieldError,
  type TrackedCallOutcome,
} from "./pageCall";
import type { FormValue } from "./RecordFormField";

/** A form that saves with its Save button: whether it saves, and why its last save was refused. */
export type ButtonSave = {
  saving: boolean;
  /** The fields the last refusal named, which the form shows under them. */
  fieldErrors: readonly PageFieldError[];
  /** Why the last save was refused, when it named none of the form's fields; shown above the buttons. */
  reason: string | null;
  /** Writes every field to the form's state and runs its `save` event's call. */
  save: (values: Readonly<Record<string, FormValue>>) => void;
  /** Puts the record's values back and forgets the refusal. */
  cancel: () => void;
};

type Form = {
  fields: readonly string[];
  setForm: (values: Readonly<Record<string, FormValue>> | undefined) => void;
  /** The form's `save` event. */
  saveEvent: { emit: () => void };
};

/** The Save button form's save: one call with the whole values map, then the record as saved. */
export function useButtonSave({ fields, setForm, saveEvent }: Form): ButtonSave {
  const { callFrom } = use(PageCall);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<Refused | null>(null);
  const named = refusal?.fieldErrors.some(({ field }) => fields.includes(field)) ?? false;
  return {
    saving,
    fieldErrors: refusal?.fieldErrors ?? NO_FIELD_ERRORS,
    reason: refusal && !named ? refusal.reason : null,
    save: (values) => {
      setForm(values);
      setSaving(true);
      void callFrom(() => saveEvent.emit(), { toast: true }).then((outcome) => {
        // The refreshed record shows once the draft is gone.
        if (outcome?.status === "saved") setForm(undefined);
        setRefusal(outcome?.status === "refused" ? outcome : null);
        setSaving(false);
      });
    },
    cancel: () => {
      setForm(undefined);
      setRefusal(null);
    },
  };
}

type Refused = Extract<TrackedCallOutcome, { status: "refused" }>;
