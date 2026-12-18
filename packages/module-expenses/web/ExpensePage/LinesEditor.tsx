import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Button, Input } from "@getbroccoli/web-sdk/ui";
import { Plus, X } from "@phosphor-icons/react";

import type { ExpenseCategoryPartsFragment } from "../__generated__/graphql";
import { linesSum } from "../expenseText";
import { t } from "../i18n";

import { CategorySelect } from "./CategorySelect";
import { type LineValues, NEW_LINE } from "./expenseValues";
import { VatRateSelect } from "./VatRateSelect";

// The server takes at most 50 lines.
const MAX_LINES = 50;

type Props = {
  lines: LineValues[];
  onChange: (lines: LineValues[]) => void;
  categories: readonly ExpenseCategoryPartsFragment[];
  currency: string;
  disabled: boolean;
};

/** An expense's lines, one row each, and what they add up to with their VAT. */
export function LinesEditor({ lines, onChange, categories, currency, disabled }: Props) {
  const sum = linesSum(lines, currency);
  const change = (index: number, line: Partial<LineValues>) =>
    onChange(lines.map((each, at) => (at === index ? { ...each, ...line } : each)));
  const label = (index: number, field: string) =>
    t("expense.line.label", { position: String(index + 1), field });

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="hidden grid-cols-[1.3fr_1.5fr_1fr_0.9fr_2rem] gap-2 border-b border-border px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase sm:grid">
        <span>{t("expense.category")}</span>
        <span>{t("expense.line.description")}</span>
        <span className="text-right">{t("expense.line.amount")}</span>
        <span className="text-right">{t("expense.vat")}</span>
      </div>
      <ul>
        {lines.map((line, index) => (
          <li
            key={index}
            className="grid grid-cols-2 gap-2 border-b border-border px-3 py-2 sm:grid-cols-[1.3fr_1.5fr_1fr_0.9fr_2rem]"
          >
            <CategorySelect
              aria-label={label(index, t("expense.category"))}
              value={line.categoryId}
              onChange={(categoryId) => change(index, { categoryId })}
              categories={categories}
              disabled={disabled}
            />
            <Input
              aria-label={label(index, t("expense.line.description"))}
              value={line.description}
              maxLength={500}
              onChange={(event) => change(index, { description: event.target.value })}
              disabled={disabled}
            />
            <Input
              aria-label={label(index, t("expense.line.amount"))}
              inputMode="decimal"
              required
              value={line.amount}
              onChange={(event) => change(index, { amount: event.target.value })}
              className="text-right tabular-nums"
              disabled={disabled}
            />
            <VatRateSelect
              aria-label={label(index, t("expense.vat"))}
              value={line.vatRate}
              onChange={(vatRate) => change(index, { vatRate })}
              disabled={disabled}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("expense.line.remove", { position: String(index + 1) })}
              disabled={disabled || lines.length === 1}
              onClick={() => onChange(lines.filter((_, at) => at !== index))}
              className="self-center"
            >
              <X aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || lines.length >= MAX_LINES}
          onClick={() => onChange([...lines, NEW_LINE])}
        >
          <Plus aria-hidden />
          {t("expense.line.add")}
        </Button>
        <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
          {sum
            ? `${t("expense.linesSum", { total: formatMoneyValue(sum.total) })} · ${t("expense.linesVat", { vat: formatMoneyValue(sum.vat) })}`
            : t("expense.linesInvalid")}
        </p>
      </div>
    </div>
  );
}
