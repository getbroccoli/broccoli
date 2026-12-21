import { Input, Label } from "@getbroccoli/web-sdk/ui";

import type { PerDiemSettingsQuery } from "../__generated__/graphql";
import { t } from "../i18n";

import { PerDiemFormErrors } from "./PerDiemFormErrors";
import { typedPercent } from "./perDiemValues";
import { RateEditButtons } from "./RateEditButtons";
import { usePerDiemSettingsForm } from "./usePerDiemSettingsForm";

type Settings = PerDiemSettingsQuery["perDiemSettings"];

/** Each meal's field, in the order the card shows them. */
const MEALS = [
  { meal: "breakfastPercent", text: "settings.perDiem.meals.breakfast" },
  { meal: "lunchPercent", text: "settings.perDiem.meals.lunch" },
  { meal: "dinnerPercent", text: "settings.perDiem.meals.dinner" },
] as const;

type Meal = (typeof MEALS)[number]["meal"];

type Props = { settings: Settings };

/** What each provided meal takes off a day abroad, as a percent of the 24-hour rate. */
export function PerDiemMeals({ settings }: Props) {
  const { draft, setDraft, invalid, saving, failure, cancel, submit } = usePerDiemSettingsForm(
    settings,
    t("settings.perDiem.meals.saved"),
    mealPercents,
  );

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-3 rounded-xl border border-border px-4 py-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="font-semibold">{t("settings.perDiem.meals.title")}</h3>
        <span className="min-w-0 flex-1 text-muted-foreground">
          {draft
            ? t("settings.perDiem.meals.hint")
            : t("settings.perDiem.meals.summary", {
                breakfast: String(settings.breakfastPercent),
                lunch: String(settings.lunchPercent),
                dinner: String(settings.dinnerPercent),
              })}
        </span>
        <RateEditButtons
          editing={draft !== null}
          saving={saving}
          editText={t("settings.perDiem.editShort")}
          onEdit={() => setDraft(draftOf(settings))}
          onCancel={cancel}
        />
      </div>
      {draft && (
        <div className="flex flex-wrap gap-4">
          {MEALS.map(({ meal, text }) => (
            <div key={meal} className="flex flex-col gap-2">
              <Label htmlFor={`per-diem-${meal}`}>{t(text)}</Label>
              <div className="flex items-center gap-2">
                <Input
                  id={`per-diem-${meal}`}
                  inputMode="numeric"
                  value={draft[meal]}
                  aria-invalid={invalid && typedPercent(draft[meal]) === null}
                  disabled={saving}
                  className="h-9 w-20 text-right"
                  onChange={(event) => setDraft({ ...draft, [meal]: event.target.value })}
                />
                <span className="text-muted-foreground">%</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <PerDiemFormErrors
        invalidText={invalid ? t("settings.perDiem.meals.invalid") : null}
        failure={failure}
      />
    </form>
  );
}

function draftOf(settings: Settings): Record<Meal, string> {
  return {
    breakfastPercent: String(settings.breakfastPercent),
    lunchPercent: String(settings.lunchPercent),
    dinnerPercent: String(settings.dinnerPercent),
  };
}

function mealPercents(draft: Record<Meal, string>) {
  const breakfastPercent = typedPercent(draft.breakfastPercent);
  const lunchPercent = typedPercent(draft.lunchPercent);
  const dinnerPercent = typedPercent(draft.dinnerPercent);
  if (breakfastPercent === null || lunchPercent === null || dinnerPercent === null) return null;
  return { breakfastPercent, lunchPercent, dinnerPercent };
}
