import { weekdayDay } from "@getbroccoli/web-sdk/format";
import { Link } from "@getbroccoli/web-sdk/router";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { Button } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, type ReactNode, useState } from "react";

import { claimTitle, type Money } from "../expenseText";
import { t } from "../i18n";

import { WarningChips } from "../WarningChips";

import { MileageAmount } from "./MileageAmount";
import { MileageFields } from "./MileageFields";
import { quoteVariables, type MileageValues } from "./mileageValues";

type ClaimLink = { id: string; title: string | null; submittedAt: string };

type StoredLine = {
  id: string;
  miles: string | null;
  ratePence: number | null;
  amount: Money;
};

type Props = {
  initial: MileageValues;
  expenseId: string | null;
  claimed: boolean;
  locked: boolean;
  claim: ClaimLink | null;
  stored: readonly StoredLine[];
  storedTotal: Money | null;
  saving: boolean;
  failure: string | undefined;
  actions?: ReactNode;
  warnings?: readonly { text: string }[];
  onSave: (values: MileageValues) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
};

/** A mileage journey: its places on the left, the priced bands on the right, no receipt. */
export function MileageScreen({
  initial,
  expenseId,
  claimed,
  locked,
  claim,
  stored,
  storedTotal,
  saving,
  failure,
  actions,
  warnings = [],
  onSave,
  onDirtyChange,
}: Props) {
  const [values, setValues] = useState(initial);
  const title = mileageTitle(values);
  const date = spendDay(values.spendDate);
  const quote: ReturnType<typeof quoteVariables> = quoteVariables(
    values,
    expenseId,
    companyToday(),
  );
  const change = (next: MileageValues) => {
    setValues(next);
    onDirtyChange?.(JSON.stringify(next) !== JSON.stringify(initial));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void onSave(values);
  };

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
          {date && <p className="text-sm text-muted-foreground">{subtitle(claim, date)}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      <div className={quote || stored.length > 0 ? "grid min-w-0 gap-8 lg:grid-cols-2" : "min-w-0"}>
        <form onSubmit={submit} className="flex min-w-0 flex-col gap-4">
          <WarningChips warnings={warnings} />
          <MileageFields values={values} onChange={change} disabled={locked || saving} />
          {locked && <p className="text-sm text-muted-foreground">{t("expense.lockedHint")}</p>}
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {t("expense.saveFailed", { message: failure })}
            </p>
          )}
          {!locked && JSON.stringify(values) !== JSON.stringify(initial) && (
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={() => change(initial)}
              >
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
    </>
  );
}

function mileageTitle(values: MileageValues): string {
  const origin = values.origin.trim();
  const destination = values.destination.trim();
  if (origin === "" || destination === "") return t("mileage.new");
  return t("mileage.route", { origin, destination });
}

function spendDay(spendDate: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(spendDate) ? weekdayDay(spendDate) : "";
}

function subtitle(claim: ClaimLink | null, date: string): ReactNode {
  const state = claim ? (
    <>
      <Link
        to="/expenses/claims/$claimId"
        params={{ claimId: claim.id }}
        className="hover:underline"
      >
        {claimTitle(claim)}
      </Link>
      {` · ${date}`}
    </>
  ) : (
    t("expense.notClaimed", { date })
  );
  return (
    <>
      {t("expenses.mileage")}
      {" · "}
      {state}
    </>
  );
}
