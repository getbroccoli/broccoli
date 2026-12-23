import { companyToday } from "@getbroccoli/web-sdk/terms";
import { Button } from "@getbroccoli/web-sdk/ui";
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

type FormProps = {
  initial: MileageValues;
  expenseId: string | null;
  claimed: boolean;
  /** Why the fields can't change; without one they can. */
  lockedReason?: string;
  stored: readonly StoredLine[];
  storedTotal: Money | null;
  saving: boolean;
  failure: string | undefined;
  warnings?: readonly { text: string }[];
  onSave: (values: MileageValues) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  /** Names the form for buttons outside it, such as a dialog's footer; its own Save then hides. */
  formId?: string;
};

type Props = FormProps & {
  /** Where the journey stands, under its title. */
  state: ReactNode;
  actions?: ReactNode;
};

/** A mileage journey: its places on the left, the priced bands on the right, no receipt. */
export function MileageScreen({ state, actions, ...form }: Props) {
  const [title, setTitle] = useState(() => mileageTitle(form.initial));
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3 pb-6">
        <title>{`${title} · ${t("app.name")}`}</title>
        <div className="flex min-w-0 flex-col gap-1">
          <h1
            tabIndex={-1}
            className="text-[26px] leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] outline-none"
          >
            {title}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("expenses.mileage")}
            {" · "}
            {state}
          </p>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      <MileageForm {...form} onValues={(values) => setTitle(mileageTitle(values))} />
    </>
  );
}

/** A journey's fields beside its priced bands. */
export function MileageForm({
  initial,
  expenseId,
  claimed,
  lockedReason,
  stored,
  storedTotal,
  saving,
  failure,
  warnings = [],
  onSave,
  onDirtyChange,
  formId,
  onValues,
}: FormProps & { onValues?: (values: MileageValues) => void }) {
  const [values, setValues] = useState(initial);
  const quote: ReturnType<typeof quoteVariables> = quoteVariables(
    values,
    expenseId,
    companyToday(),
  );
  const change = (next: MileageValues) => {
    setValues(next);
    onValues?.(next);
    onDirtyChange?.(JSON.stringify(next) !== JSON.stringify(initial));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void onSave(values);
  };

  return (
    <div className={quote || stored.length > 0 ? "grid min-w-0 gap-8 lg:grid-cols-2" : "min-w-0"}>
      <form id={formId} onSubmit={submit} className="flex min-w-0 flex-col gap-4">
        <WarningChips warnings={warnings} />
        <MileageFields values={values} onChange={change} disabled={!!lockedReason || saving} />
        {lockedReason && <p className="text-sm text-muted-foreground">{lockedReason}</p>}
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {t("expense.saveFailed", { message: failure })}
          </p>
        )}
        {!lockedReason && !formId && JSON.stringify(values) !== JSON.stringify(initial) && (
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={saving} onClick={() => change(initial)}>
              {t("settings.expenses.cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {t("expense.save")}
            </Button>
          </div>
        )}
      </form>
      <MileageAmount input={quote} claimed={claimed} stored={stored} storedTotal={storedTotal} />
    </div>
  );
}

function mileageTitle(values: MileageValues): string {
  const origin = values.origin.trim();
  const destination = values.destination.trim();
  if (origin === "" || destination === "") return t("mileage.new");
  return t("mileage.route", { origin, destination });
}
