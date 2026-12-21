import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";

import { partsText, periodText } from "./perDiemText";
import { PlacePicker } from "./PlacePicker";
import { PER_DIEM_MEALS, type PerDiemDay, type PerDiemRow, withMeal } from "./perDiemValues";

type Props = {
  row: PerDiemRow;
  /** Abroad, each period can be priced at another place. */
  showPlace: boolean;
  disabled: boolean;
  onChange: (day: PerDiemDay) => void;
};

/** A 24-hour period of the calculation, changeable on its own. */
export function PerDiemPeriodRow({ row, showPlace, disabled, onChange }: Props) {
  const { day, line } = row;
  const period = periodText(row.start, row.end);
  return (
    <li className="flex flex-col gap-2 border-b border-border pb-3 text-sm last:border-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <span className="flex flex-col">
          <span>{period}</span>
          {line?.parts && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {partsText(line.parts)}
            </span>
          )}
        </span>
        {line && (
          <span className="flex flex-col items-end tabular-nums">
            <span>{formatMoneyValue(line.amount)}</span>
            {line.original && (
              <span className="text-xs text-muted-foreground">
                {formatMoneyValue(line.original)}
              </span>
            )}
          </span>
        )}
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
