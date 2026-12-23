import {
  CURRENCY_CODES,
  CURRENCY_MINOR_UNITS,
  parseMoneyAmount,
} from "@getbroccoli/web-sdk/format";
import { FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";
import { useImperativeHandle, useRef, useState, type Ref } from "react";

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
  commitRef?: Ref<() => boolean>;
};

/** A money field: an amount typed in a chosen currency, committed on blur or Enter. */
export function MoneyInput({
  id,
  field,
  value,
  error,
  hint,
  disabled,
  onChange,
  commitRef,
}: Props) {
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
  if (typed.sourceKey !== sourceKey) setTyped(initial);
  const draft = typed.sourceKey === sourceKey ? typed : initial;
  const fixed = field.anyCurrency === false;
  const scale = CURRENCY_MINOR_UNITS[draft.currency];
  const message = draft.invalid ? amountError(draft.text, draft.currency, scale) : error;
  const describedBy = describedByOf(id, hint, message);
  const input = useRef<HTMLInputElement>(null);

  const commit = () => {
    if (disabled) return true;
    const { text, currency } = draft;
    const amountText = text.trim();
    if (amountText === "") {
      if (hasMoneyAmount(current)) onChange(null);
      setTyped({ ...draft, text: "", invalid: false });
      return true;
    }
    const money = parseMoneyAmount(amountText, currency);
    if (!money) {
      setTyped({ ...draft, invalid: true });
      return false;
    }
    if (
      current &&
      hasMoneyAmount(current) &&
      current.minor === money.minor &&
      current.currency === money.currency
    ) {
      setTyped({ ...draft, text: moneyAmountTextOf(money), invalid: false });
      return true;
    }
    onChange(money);
    return true;
  };
  useImperativeHandle(commitRef, () => () => {
    const valid = commit();
    if (!valid) input.current?.focus();
    return valid;
  });

  return (
    <div className="grid grid-cols-1 gap-1.5">
      <FieldLabel htmlFor={id} label={field.label} hint={hint} />
      <div
        className="flex flex-wrap items-center gap-2"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) commit();
        }}
      >
        <Input
          ref={input}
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
          disabled={disabled || fixed}
          aria-invalid={message !== undefined}
          aria-describedby={describedBy}
          onChange={(event) => setTyped({ ...draft, currency: event.target.value, invalid: false })}
          className="h-9 min-w-0 max-w-full rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        >
          <option value="" disabled>
            {t("processes.form.chooseCurrency")}
          </option>
          {fixed
            ? draft.currency && (
                <option value={draft.currency}>{currencyLabelOf(draft.currency)}</option>
              )
            : currencyOptions}
        </select>
      </div>
      <FieldError id={`${id}-error`} message={message} />
    </div>
  );
}

function amountError(text: string, currency: string, scale: number | undefined): string {
  if (currency === "") return t("processes.form.chooseCurrency");
  if (/[,\s]/.test(text.trim())) return t("processes.form.moneyGrouping");
  return scale === 0
    ? t("processes.form.moneyWhole", { currency })
    : t("processes.form.moneyDecimal", { currency, count: String(scale) });
}

const currencyOptions = CURRENCY_CODES.map((code) => (
  <option key={code} value={code}>
    {currencyLabelOf(code)}
  </option>
));
