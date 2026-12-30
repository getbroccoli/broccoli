import { companyToday } from "@getbroccoli/web-sdk/terms";
import { type FormEvent, type ReactNode, useState } from "react";

import type { Money } from "../expenseText";
import { t } from "../i18n";

import { WarningChips } from "../WarningChips";

import { MileageAmount } from "./MileageAmount";
import { MileageFields } from "./MileageFields";
import { quoteVariables, type MileageValues } from "./mileageValues";

type StoredLine = {
  id: string;
  miles: string | null;
  ratePence: number | null;
  amount: Money;
};

type Journey = {
  expenseId: string | null;
  claimed: boolean;
  stored: readonly StoredLine[];
  storedTotal: Money | null;
  warnings?: readonly { text: string }[];
};

type FormProps = Journey & {
  initial: MileageValues;
  saving: boolean;
  failure: string | undefined;
  onSave: (values: MileageValues) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  /** Names the form for the button that saves it, in the dialog's footer. */
  formId: string;
};

/** A new journey, saved by its dialog's button. */
export function MileageForm({
  initial,
  saving,
  failure,
  onSave,
  onDirtyChange,
  formId,
  ...journey
}: FormProps) {
  const [values, setValues] = useState(initial);
  const change = (next: MileageValues) => {
    setValues(next);
    onDirtyChange?.(JSON.stringify(next) !== JSON.stringify(initial));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void onSave(values);
  };

  return (
    <form id={formId} onSubmit={submit}>
      <MileageScreen {...journey} values={values} onChange={change} disabled={saving}>
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {t("expense.saveFailed", { message: failure })}
          </p>
        )}
      </MileageScreen>
    </form>
  );
}

type Props = Journey & {
  values: MileageValues;
  onChange: (values: MileageValues) => void;
  disabled: boolean;
  /** What stands under the fields, such as why they can't change. */
  children: ReactNode;
};

/** A journey's fields beside its priced bands. */
export function MileageScreen({
  values,
  onChange,
  disabled,
  expenseId,
  claimed,
  stored,
  storedTotal,
  warnings = [],
  children,
}: Props) {
  const quote = quoteVariables(values, expenseId, companyToday());
  return (
    <div className={quote || stored.length > 0 ? "grid min-w-0 gap-8 lg:grid-cols-2" : "min-w-0"}>
      <div className="flex min-w-0 flex-col gap-4">
        <WarningChips warnings={warnings} />
        <MileageFields values={values} onChange={onChange} disabled={disabled} />
        {children}
      </div>
      <MileageAmount input={quote} claimed={claimed} stored={stored} storedTotal={storedTotal} />
    </div>
  );
}
