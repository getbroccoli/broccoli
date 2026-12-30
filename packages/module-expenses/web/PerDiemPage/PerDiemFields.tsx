import { Checkbox, Input, Label } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import type { Money } from "../expenseText";
import { useFieldProblem } from "../fieldProblem";
import { t } from "../i18n";

import { DateTimeField } from "./DateTimeField";
import { PerDiemCalculation } from "./PerDiemCalculation";
import {
  PER_DIEM_MEALS,
  type PerDiemDay,
  perDiemDays,
  type PerDiemLine,
  type PerDiemValues,
  withMeal,
  withTripChange,
} from "./perDiemValues";
import { PlacePicker } from "./PlacePicker";

type Props = {
  values: PerDiemValues;
  onChange: (values: PerDiemValues) => void;
  disabled: boolean;
  /** Marks the times still to fill in after a save was refused for them. */
  invalidTimes?: boolean;
  /** The saved trip; none for a new one. */
  expenseId?: string;
  /** The saved trip's lines and total, shown while the trip is locked; otherwise the live quote shows. */
  stored?: { lines: readonly PerDiemLine[]; total: Money | null };
  /** What stands under the fields, such as why they can't change. */
  children: ReactNode;
};

/** A per diem trip's times, destination and meals beside what it pays. */
export function PerDiemFields({
  values,
  onChange,
  disabled,
  invalidTimes = false,
  expenseId,
  stored,
  children,
}: Props) {
  const problemOf = useFieldProblem();
  const [leave, back] = [problemOf("leaveAt"), problemOf("returnAt")];
  const set = (change: Partial<PerDiemValues>) => onChange({ ...values, ...change });
  const setDay = (index: number, day: PerDiemDay) =>
    set({ days: perDiemDays(values).map((each, at) => (at === index ? day : each)) });

  return (
    <div className="grid min-w-0 gap-8 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <Field id="per-diem-description" label={t("perDiem.description")}>
          <Input
            id="per-diem-description"
            maxLength={200}
            placeholder={t("perDiem.descriptionPlaceholder")}
            value={values.description}
            onChange={(event) => set({ description: event.target.value })}
            disabled={disabled}
          />
        </Field>
        <Field id="per-diem-leave" label={t("perDiem.leave")}>
          <DateTimeField
            id="per-diem-leave"
            label={t("perDiem.leave")}
            value={values.leaveAt}
            invalid={leave.note !== null || (invalidTimes && !values.leaveAt)}
            onChange={(leaveAt) => set({ leaveAt })}
            disabled={disabled}
          />
          {leave.note}
        </Field>
        <Field id="per-diem-return" label={t("perDiem.return")}>
          <DateTimeField
            id="per-diem-return"
            label={t("perDiem.return")}
            value={values.returnAt}
            invalid={back.note !== null || (invalidTimes && !values.returnAt)}
            fromDate={values.leaveAt.split("T")[0] || undefined}
            onChange={(returnAt) => set({ returnAt })}
            disabled={disabled}
          />
          {back.note}
        </Field>
        <Field id="per-diem-destination" label={t("perDiem.destination")}>
          <PlacePicker
            id="per-diem-destination"
            placeId={values.placeId}
            onPick={(placeId) => set(withTripChange(values, { placeId }))}
            disabled={disabled}
          />
          {values.placeId && (
            <p className="text-xs text-muted-foreground">{t("perDiem.destinationHint")}</p>
          )}
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{t("perDiem.meals")}</legend>
          <p className="text-xs text-muted-foreground">
            {values.placeId ? t("perDiem.mealsHintAbroad") : t("perDiem.mealsHintUk")}
          </p>
          <div className="flex flex-wrap gap-4 pt-1">
            {PER_DIEM_MEALS.map((meal) => (
              <Label key={meal} className="flex items-center gap-2 font-normal">
                <Checkbox
                  checked={values.meals.includes(meal)}
                  disabled={disabled}
                  onCheckedChange={(checked) =>
                    set(withTripChange(values, { meals: withMeal(values.meals, meal, checked) }))
                  }
                />
                {t(`perDiem.meal.${meal}`)}
              </Label>
            ))}
          </div>
        </fieldset>
        {children}
      </div>
      <PerDiemCalculation
        values={values}
        expenseId={expenseId}
        stored={stored && stored.lines.length > 0 ? stored : null}
        disabled={disabled}
        onDayChange={setDay}
      />
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
