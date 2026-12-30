import { companyToday } from "@getbroccoli/web-sdk/terms";
import { DatePicker, Notice } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { t } from "../i18n";

import { Mark } from "./ReceiptMark";
import { Row } from "./Row";

const FIELD = "expense-date";
/** The one thing said about the date: it is missing, or it is after today. */
const NOTE = "expense-date-note";

type Props = {
  /** `YYYY-MM-DD`, or "" when a reading found no date. */
  value: string;
  /** The "From receipt" note while the date is the one that was read. */
  fromReceipt: string | null;
  disabled: boolean;
  onChange: (spendDate: string) => void;
};

/** The spend date. A form without one isn't sent, and a printed date after today asks for a check. */
export function DateRow({ value, fromReceipt, disabled, onChange }: Props) {
  const [refused, setRefused] = useState(false);
  const missing = refused && !value;
  const afterToday = value > companyToday();
  return (
    <Row id={FIELD} label={t("expense.date")} field="DATE">
      {/* A row, so the picker's flex-1 widens it instead of squashing its height. */}
      <div className="flex">
        <DatePicker
          id={FIELD}
          aria-label={t("expense.date")}
          aria-invalid={missing}
          aria-describedby={missing || afterToday ? NOTE : undefined}
          value={value}
          placeholder={t("expense.pickDate")}
          toDate={companyToday()}
          onChange={onChange}
          disabled={disabled}
        />
        {/* The picker is a button, which a form can't require. This hidden field stops the submit. */}
        <input
          hidden
          required
          value={value}
          onChange={() => undefined}
          onInvalid={(event) => {
            event.preventDefault();
            setRefused(true);
            document.getElementById(FIELD)?.focus();
          }}
        />
      </div>
      {missing && (
        <p id={NOTE} role="alert" className="text-sm text-destructive">
          {t("expense.dateRequired")}
        </p>
      )}
      <Mark text={fromReceipt} />
      {afterToday && <Notice id={NOTE}>{t("expense.dateAfterToday")}</Notice>}
    </Row>
  );
}
