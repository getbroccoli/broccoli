import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { Money } from "../expenseText";
import { t } from "../i18n";

import { PlacePicker } from "./PlacePicker";
import { PER_DIEM_MEALS, type PerDiemDay, withMeal } from "./perDiemValues";

type Props = {
  row: PerDiemRow;
  day: PerDiemDay;
  /** Abroad, each period can be priced at another place. */
  showPlace: boolean;
  disabled: boolean;
  onChange: (day: PerDiemDay) => void;
};

/** One priced period's times and amount, with its place and meals provided. */
export type PerDiemRow = { start: string; end: string; amount: Money; original?: Money | null };

/** A 24-hour period of the calculation, changeable on its own. */
export function PerDiemPeriodRow({ row, day, showPlace, disabled, onChange }: Props) {
  const period = t("perDiem.period", { start: shownTime(row.start), end: shownTime(row.end) });
  return (
    <li className="flex flex-col gap-2 border-b border-border pb-3 text-sm last:border-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <span>{period}</span>
        <span className="flex flex-col items-end tabular-nums">
          <span>{formatMoneyValue(row.amount)}</span>
          {row.original && (
            <span className="text-xs text-muted-foreground">{formatMoneyValue(row.original)}</span>
          )}
        </span>
      </div>
      <div role="group" aria-label={period} className="flex flex-wrap items-center gap-2">
        {showPlace && (
          <PlacePicker
            size="sm"
            label={t("perDiem.destination")}
            placeId={day.placeId}
            onPick={(placeId) => onChange({ ...day, placeId })}
            disabled={disabled}
          />
        )}
        {PER_DIEM_MEALS.map((meal) => {
          const provided = day.meals.includes(meal);
          const name = t(`perDiem.meal.${meal}`);
          return (
            <Button
              key={meal}
              type="button"
              size="icon-xs"
              variant={provided ? "default" : "secondary"}
              aria-pressed={provided}
              aria-label={name}
              title={name}
              disabled={disabled}
              onClick={() => onChange({ ...day, meals: withMeal(day.meals, meal, !provided) })}
            >
              {name.charAt(0)}
            </Button>
          );
        })}
      </div>
    </li>
  );
}

function shownTime(local: string): string {
  return local.replace("T", " ");
}
