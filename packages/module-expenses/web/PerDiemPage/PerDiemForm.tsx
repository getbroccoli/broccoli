import { type FormEvent, useState } from "react";

import { t } from "../i18n";

import { PerDiemFields } from "./PerDiemFields";
import type { PerDiemValues } from "./perDiemValues";

type Props = {
  initial: PerDiemValues;
  saving: boolean;
  failure: string | undefined;
  invalidTimes: boolean;
  onSave: (values: PerDiemValues) => Promise<void>;
  onDirtyChange?: (dirty: boolean, values: PerDiemValues) => void;
  /** Names the form for the button that saves it, in the dialog's footer. */
  formId: string;
};

/** A new per diem trip, saved by its dialog's button. */
export function PerDiemForm({
  initial,
  saving,
  failure,
  invalidTimes,
  onSave,
  onDirtyChange,
  formId,
}: Props) {
  const [values, setValues] = useState(initial);
  const change = (next: PerDiemValues) => {
    setValues(next);
    onDirtyChange?.(JSON.stringify(next) !== JSON.stringify(initial), next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void onSave(values);
  };

  return (
    <form id={formId} onSubmit={submit}>
      <PerDiemFields
        values={values}
        onChange={change}
        disabled={saving}
        invalidTimes={invalidTimes}
      >
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {t("expense.saveFailed", { message: failure })}
          </p>
        )}
      </PerDiemFields>
    </form>
  );
}
