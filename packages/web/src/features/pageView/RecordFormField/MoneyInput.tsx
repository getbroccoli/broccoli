import {
  currencyLabelOf,
  CURRENCY_CODES,
  CURRENCY_MINOR_UNITS,
  parseMoneyAmount,
} from "@getbroccoli/web-sdk/format";
import { FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";
import { useImperativeHandle, useRef, useState, type Ref } from "react";

import { t } from "@/i18n";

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

type TypedMoney = { text: string; currency: string; invalid: boolean; from: MoneyValue | null };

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
  // The currency picked for an amount still empty.
  const [picked, setPicked] = useState(current?.currency ?? fallbackCurrency);
  // The amount being typed and the value it began from, which a value a refetch brings leaves alone;
  // null shows the value.
  const [typed, setTyped] = useState<TypedMoney | null>(null);
  const draft = typed ?? {
    text: moneyAmountTextOf(current),
    currency: hasMoneyAmount(current) ? current.currency : picked,
    invalid: false,
    from: current,
  };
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
      setPicked(currency);
      setTyped(null);
      if (hasMoneyAmount(current) && hasMoneyAmount(draft.from)) onChange(null);
      return true;
    }
    const money = parseMoneyAmount(amountText, currency);
    if (!money) {
      setTyped({ ...draft, invalid: true });
      return false;
    }
    setTyped(null);
    // An amount typed back to what it was changes nothing, so a newer one stays.
    if (!isSameMoney(money, current) && !isSameMoney(money, draft.from)) onChange(money);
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
            // In a Dialog, Enter goes on to press its primary action with the committed amount.
            if (event.key === "Enter" && !commit()) event.preventDefault();
            if (event.key === "Escape" && typed) {
              event.stopPropagation();
              setTyped(null);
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
          className="h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:bg-input/50 disabled:opacity-50"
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

function isSameMoney(money: MoneyValue, other: MoneyValue | null): boolean {
  return money.minor === other?.minor && money.currency === other.currency;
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
