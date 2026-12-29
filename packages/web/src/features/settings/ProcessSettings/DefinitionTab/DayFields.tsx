import { t } from "@/i18n";

import type { DayOffset, StepDay } from "../definition";
import { type Choice, SelectField, WholeNumberField } from "../fields";

type Props = {
  legend: string;
  day: StepDay;
  /** What the day may be counted from; left out where that is fixed. */
  anchors?: readonly Choice[];
  onChange: (day: StepDay) => void;
};

/** A day counted from another: "5 working days before Start date". */
export function DayFields({ legend, day, anchors, onChange }: Props) {
  const direction = day.amount === 0 ? "on" : day.amount < 0 ? "before" : "after";
  const count = Math.abs(day.amount) || 1;
  const change = (next: string, amount: number) =>
    onChange({ ...day, amount: next === "on" ? 0 : next === "before" ? -amount : amount });
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      {direction !== "on" && (
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <WholeNumberField
            label={t("processBuilder.day.count")}
            labelHidden
            value={count}
            min={1}
            onChange={(amount) => change(direction, amount)}
          />
          <SelectField
            label={t("processBuilder.day.unit")}
            labelHidden
            value={day.unit}
            choices={UNITS}
            onChange={(unit) => onChange({ ...day, unit: unit as DayOffset["unit"] })}
          />
        </div>
      )}
      <div className={anchors && "grid grid-cols-[7rem_1fr] gap-2"}>
        <SelectField
          label={t("processBuilder.day.directionLabel")}
          labelHidden
          value={direction}
          choices={DIRECTIONS}
          onChange={(next) => change(next, count)}
        />
        {anchors && (
          <SelectField
            label={t("processBuilder.day.anchorLabel")}
            labelHidden
            value={anchorValue(day)}
            choices={anchors}
            onChange={(value) => onChange({ ...day, from: anchorOf(value) })}
          />
        )}
      </div>
    </fieldset>
  );
}

const UNITS: Choice[] = (["calendar_days", "business_days"] as const).map((value) => ({
  value,
  label: t(`processBuilder.day.unit.${value}`),
}));
const DIRECTIONS: Choice[] = (["before", "on", "after"] as const).map((value) => ({
  value,
  label: t(`processBuilder.day.direction.${value}`),
}));

function anchorValue({ from = "process_start" }: StepDay): string {
  return typeof from === "object" ? `date:${from.recordDate}` : from;
}

function anchorOf(value: string): StepDay["from"] {
  if (value.startsWith("date:")) return { recordDate: value.slice("date:".length) };
  return value === "step_start" ? value : "process_start";
}
