import {
  CURRENCY_CODES,
  CURRENCY_MINOR_UNITS,
  parseMoneyAmount,
} from "@getbroccoli/web-sdk/format";
import { FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { t } from "@/i18n";
import { currencyLabelOf } from "@/lib/currencyLabel";

import { describedByOf } from "../describedByOf";
import { FieldLabel } from "../FieldLabel";
import type { ListField } from "../listField";
import { hasMoneyAmount, moneyAmountTextOf, moneyValueOf, type MoneyValue } from "../moneyValue";

type Props = {
  id: string;
  field: ListField;
  value: unknown;
  /** The page action's refusal of this field's value, which it shows and which marks the field invalid. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  disabled: boolean;
  onChange: (value: MoneyValue | null) => void;
};

/** A money field: an amount typed in a chosen currency, committed on blur or Enter. */
export function MoneyInput({ id, field, value, error, hint, disabled, onChange }: Props) {
  const current = moneyValueOf(value);
  const fallbackCurrency = field.currency ?? "";
  const sourceKey = current ? `${current.currency}:${current.minor}` : fallbackCurrency;
  const initial = {
    sourceKey,
    text: moneyAmountTextOf(current),
    currency: current?.currency ?? fallbackCurrency,
    invalid: false,
  };
  // The text and currency the person typed; a saved value or refetch replaces them.
  const [typed, setTyped] = useState(initial);
  const draft = typed.sourceKey === sourceKey ? typed : initial;
  const selectDisabled = disabled || field.anyCurrency === false;
  const scale = CURRENCY_MINOR_UNITS[draft.currency];
  const message = draft.invalid
    ? draft.currency === ""
      ? t("processes.form.chooseCurrency")
      : scale === 0
        ? t("processes.form.moneyWhole", { currency: draft.currency })
        : t("processes.form.moneyDecimal", { currency: draft.currency, count: String(scale) })
    : error;
  const describedBy = describedByOf(id, hint, message);

  const commit = () => {
    const { text, currency } = draft;
    const amountText = text.trim();
    if (amountText === "") {
      if (hasMoneyAmount(current)) onChange(null);
      setTyped({ ...draft, text: "", invalid: false });
      return;
    }
    const money = parseMoneyAmount(amountText, currency);
    if (!money) {
      setTyped({ ...draft, invalid: true });
      return;
    }
    if (
      current &&
      hasMoneyAmount(current) &&
      current.minor === money.minor &&
      current.currency === money.currency
    ) {
      setTyped({ ...draft, text: moneyAmountTextOf(money), invalid: false });
      return;
    }
    onChange(money);
  };

  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <div
        className="flex flex-wrap items-center gap-2"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) commit();
        }}
      >
        <Input
          id={id}
          type="text"
          inputMode="decimal"
          value={draft.text}
          disabled={disabled}
          onChange={(event) => setTyped({ ...draft, text: event.target.value, invalid: false })}
          aria-invalid={message !== undefined}
          aria-describedby={describedBy}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            }
            if (event.key === "Escape") {
              event.stopPropagation();
              setTyped(initial);
            }
          }}
        />
        <Label htmlFor={`${id}-currency`} className="sr-only">
          {t("processes.form.currency")}
        </Label>
        <select
          id={`${id}-currency`}
          value={draft.currency}
          disabled={selectDisabled}
          aria-invalid={message !== undefined}
          aria-describedby={describedBy}
          onChange={(event) => setTyped({ ...draft, currency: event.target.value, invalid: false })}
          className="h-9 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        >
          <option value="" disabled>
            {t("processes.form.chooseCurrency")}
          </option>
          {CURRENCY_CODES.map((code) => (
            <option key={code} value={code}>
              {currencyLabelOf(code)}
            </option>
          ))}
        </select>
      </div>
      <FieldError id={`${id}-error`} message={message} />
    </div>
  );
}
