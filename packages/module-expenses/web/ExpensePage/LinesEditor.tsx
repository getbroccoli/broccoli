import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Button } from "@getbroccoli/web-sdk/ui";
import { Plus, X } from "@phosphor-icons/react";

import type { ExpenseCategoryPartsFragment } from "../__generated__/graphql";
import type { linesSum } from "../expenseText";
import { t } from "../i18n";

import { type LineValues, NEW_LINE } from "./expenseValues";
import { LineFields } from "./LineFields";
import type { ReceiptBoxName } from "./receiptBoxes";

// The server takes at most 50 lines.
const MAX_LINES = 50;

type Props = {
  lines: LineValues[];
  /** Each line's box on the receipt, which stands out while the line is edited. */
  boxNames: readonly (ReceiptBoxName | null)[];
  onChange: (lines: LineValues[]) => void;
  categories: readonly ExpenseCategoryPartsFragment[];
  disabled: boolean;
  /** Off when the company is not VAT registered. */
  showVat?: boolean;
  sum: ReturnType<typeof linesSum>;
};

/** An expense's lines, one row each, and what they add up to with their VAT. */
export function LinesEditor({
  lines,
  boxNames,
  onChange,
  categories,
  disabled,
  showVat = true,
  sum,
}: Props) {
  return (
    <div className="@container overflow-hidden rounded-xl border border-border">
      <div
        className={
          showVat
            ? "hidden grid-cols-[1.5fr_1.3fr_1fr_0.9fr_2rem] gap-2 border-b border-border px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase @2xl:grid"
            : "hidden grid-cols-[1.5fr_1.3fr_1fr_2rem] gap-2 border-b border-border px-3 py-2 text-[11px] tracking-wide text-muted-foreground uppercase @2xl:grid"
        }
      >
        <span>{t("expense.category")}</span>
        <span>{t("expense.line.description")}</span>
        <span className="text-right">{t("expense.line.amount")}</span>
        {showVat && <span className="text-right">{t("expense.vat")}</span>}
      </div>
      <ul>
        {lines.map((line, index) => (
          <li
            key={index}
            data-receipt-field={boxNames[index] ?? undefined}
            className={
              showVat
                ? "grid grid-cols-[1fr_1fr_2rem] gap-2 border-b border-border px-3 py-2 @2xl:grid-cols-[1.5fr_1.3fr_1fr_0.9fr_2rem]"
                : "grid grid-cols-[1fr_1fr_2rem] gap-2 border-b border-border px-3 py-2 @2xl:grid-cols-[1.5fr_1.3fr_1fr_2rem]"
            }
          >
            <LineFields
              line={line}
              position={index + 1}
              onChange={(change) =>
                onChange(lines.map((each, at) => (at === index ? { ...each, ...change } : each)))
              }
              categories={categories}
              disabled={disabled}
              showVat={showVat}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("expense.line.remove", { position: String(index + 1) })}
              disabled={disabled || lines.length === 1}
              onClick={() => onChange(lines.filter((_, at) => at !== index))}
              className="self-center @max-2xl:col-start-3 @max-2xl:row-start-1 @max-2xl:row-end-3 @max-sm:row-end-4"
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
            ? showVat
              ? `${t("expense.linesSum", { total: formatMoneyValue(sum.total) })} · ${t("expense.linesVat", { vat: formatMoneyValue(sum.vat) })}`
              : t("expense.linesSum", { total: formatMoneyValue(sum.total) })
            : t("expense.linesInvalid")}
        </p>
      </div>
    </div>
  );
}
