import { Button, Checkbox, Input, Label } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";

import type { Money } from "../expenseText";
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
  initial: PerDiemValues;
  /** The saved trip; none for a new one. */
  expenseId?: string;
  /** The saved trip's lines and total, shown while the form is locked; otherwise the live quote shows. */
  stored?: { lines: readonly PerDiemLine[]; total: Money | null };
  /** Why the fields can't change; without one they can. */
  lockedReason?: string;
  saving: boolean;
  failure: string | undefined;
  invalidTimes: boolean;
  onSave: (values: PerDiemValues) => Promise<void>;
  onDirtyChange?: (dirty: boolean, values: PerDiemValues) => void;
  /** Names the form for buttons outside it, such as a dialog's footer; its own Save then hides. */
  formId?: string;
};

/** A per diem trip's times, destination and meals beside what it pays. */
export function PerDiemForm({
  initial,
  expenseId,
  stored,
  lockedReason,
  saving,
  failure,
  invalidTimes,
  onSave,
  onDirtyChange,
  formId,
}: Props) {
  const [values, setValues] = useState(initial);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const disabled = !!lockedReason || saving;
  const set = (change: Partial<PerDiemValues>) => {
    const next = { ...values, ...change };
    setValues(next);
    onDirtyChange?.(JSON.stringify(next) !== JSON.stringify(initial), next);
  };
  const setDay = (index: number, day: PerDiemDay) =>
    set({ days: perDiemDays(values).map((each, at) => (at === index ? day : each)) });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void onSave(values);
  };

  return (
    <div className="grid min-w-0 gap-8 lg:grid-cols-2">
      <form id={formId} onSubmit={submit} className="flex min-w-0 flex-col gap-4">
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
            invalid={invalidTimes && !values.leaveAt}
            onChange={(leaveAt) => set({ leaveAt })}
            disabled={disabled}
          />
        </Field>
        <Field id="per-diem-return" label={t("perDiem.return")}>
          <DateTimeField
            id="per-diem-return"
            label={t("perDiem.return")}
            value={values.returnAt}
            invalid={invalidTimes && !values.returnAt}
            fromDate={values.leaveAt.split("T")[0] || undefined}
            onChange={(returnAt) => set({ returnAt })}
            disabled={disabled}
          />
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
        {lockedReason && <p className="text-sm text-muted-foreground">{lockedReason}</p>}
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {t("expense.saveFailed", { message: failure })}
          </p>
        )}
        {!lockedReason && !formId && dirty && (
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={saving} onClick={() => set(initial)}>
              {t("settings.expenses.cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {t("expense.save")}
            </Button>
          </div>
        )}
      </form>
      <PerDiemCalculation
        values={values}
        expenseId={expenseId}
        stored={!!lockedReason && stored && stored.lines.length > 0 ? stored : null}
        disabled={disabled}
        onDayChange={setDay}
      />
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
