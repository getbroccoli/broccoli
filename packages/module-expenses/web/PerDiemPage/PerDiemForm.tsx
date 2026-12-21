import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import {
  Button,
  Checkbox,
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@getbroccoli/web-sdk/ui";
import { CaretDown } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";

import {
  type PerDiemMeal,
  PerDiemPlacesDocument,
  type PerDiemPlacesQuery,
  PerDiemQuoteDocument,
} from "../__generated__/graphql";
import { t } from "../i18n";

import { perDiemInput, type PerDiemValues } from "./perDiemValues";

const MEALS: readonly PerDiemMeal[] = ["BREAKFAST", "LUNCH", "DINNER"];

type Place = PerDiemPlacesQuery["perDiemRates"][number];

type Props = {
  initial: PerDiemValues;
  locked: boolean;
  saving: boolean;
  failure: string | undefined;
  onSave: (values: PerDiemValues) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  /** Names the form for buttons outside it, such as a dialog's footer; its own Save then hides. */
  formId?: string;
};

/** A per diem trip's times, destination and meals beside what it pays. */
export function PerDiemForm({
  initial,
  locked,
  saving,
  failure,
  onSave,
  onDirtyChange,
  formId,
}: Props) {
  const [values, setValues] = useState(initial);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const disabled = locked || saving;
  const set = (change: Partial<PerDiemValues>) => {
    const next = { ...values, ...change };
    setValues(next);
    onDirtyChange?.(JSON.stringify(next) !== JSON.stringify(initial));
  };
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
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="per-diem-leave" label={t("perDiem.leave")}>
            <Input
              id="per-diem-leave"
              type="datetime-local"
              required
              value={values.leaveAt}
              onChange={(event) => set({ leaveAt: event.target.value })}
              disabled={disabled}
            />
          </Field>
          <Field id="per-diem-return" label={t("perDiem.return")}>
            <Input
              id="per-diem-return"
              type="datetime-local"
              required
              min={values.leaveAt || undefined}
              value={values.returnAt}
              onChange={(event) => set({ returnAt: event.target.value })}
              disabled={disabled}
            />
          </Field>
        </div>
        <Field id="per-diem-destination" label={t("perDiem.destination")}>
          <PlacePicker
            id="per-diem-destination"
            placeId={values.placeId}
            onPick={(placeId) => set({ placeId })}
            disabled={disabled}
          />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{t("perDiem.meals")}</legend>
          <p className="text-xs text-muted-foreground">{t("perDiem.mealsHint")}</p>
          <div className="flex flex-wrap gap-4 pt-1">
            {MEALS.map((meal) => (
              <Label key={meal} className="flex items-center gap-2 font-normal">
                <Checkbox
                  checked={values.meals.includes(meal)}
                  disabled={disabled}
                  onCheckedChange={(checked) =>
                    set({
                      meals: checked
                        ? MEALS.filter((each) => each === meal || values.meals.includes(each))
                        : values.meals.filter((each) => each !== meal),
                    })
                  }
                />
                {t(`perDiem.meal.${meal}`)}
              </Label>
            ))}
          </div>
        </fieldset>
        {locked && <p className="text-sm text-muted-foreground">{t("expense.lockedHint")}</p>}
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {t("expense.saveFailed", { message: failure })}
          </p>
        )}
        {!locked && !formId && dirty && (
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
      <PerDiemCalculation values={values} />
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id} className="text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

function usePlaces() {
  const { data } = useQuery(PerDiemPlacesDocument, { fetchPolicy: "cache-first" });
  return data?.perDiemRates ?? [];
}

function placeName(place: Place | undefined): string {
  if (!place) return t("perDiem.uk");
  return place.city ? `${place.city}, ${place.country}` : place.country;
}

function PlacePicker({
  id,
  placeId,
  onPick,
  disabled,
}: {
  id: string;
  placeId: string | null;
  onPick: (placeId: string | null) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const places = usePlaces();
  const pick = (next: string | null) => {
    onPick(next);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            className="justify-between font-normal"
          />
        }
      >
        {placeName(places.find((place) => place.id === placeId))}
        <CaretDown aria-hidden className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-(--anchor-width) p-0" align="start">
        <Command label={t("perDiem.destination")}>
          <CommandInput placeholder={t("perDiem.searchPlaces")} autoFocus />
          <CommandList>
            <CommandItem value={t("perDiem.uk")} onSelect={() => pick(null)}>
              {t("perDiem.uk")}
            </CommandItem>
            {places.map((place) => (
              <CommandItem
                key={place.id}
                value={`${placeName(place)} ${place.id}`}
                onSelect={() => pick(place.id)}
              >
                {placeName(place)}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** What the trip pays now, one line per 24 hours from leaving. */
function PerDiemCalculation({ values }: { values: PerDiemValues }) {
  const input = perDiemInput(values);
  const { data, error } = useQuery(PerDiemQuoteDocument, {
    variables: { input: input! },
    skip: input === null,
  });
  const quote = input ? data?.perDiemQuote : undefined;
  return (
    <section
      aria-labelledby="per-diem-calculation"
      className="flex flex-col gap-3 rounded-xl border border-border p-4"
    >
      <h2 id="per-diem-calculation" className="text-[15px] font-semibold">
        {t("perDiem.calculation")}
      </h2>
      {!input && <p className="text-sm text-muted-foreground">{t("perDiem.fillTimes")}</p>}
      {input && error && (
        <p role="alert" className="text-sm text-destructive">
          {t("perDiem.quoteFailed", { message: error.message })}
        </p>
      )}
      {quote && (
        <>
          <ul className="flex flex-col gap-2">
            {quote.lines.map((line) => (
              <li key={line.start} className="flex items-start justify-between gap-3 text-sm">
                <span className="flex flex-col">
                  <span>
                    {t("perDiem.period", {
                      start: shownTime(line.start),
                      end: shownTime(line.end),
                    })}
                  </span>
                  {line.taxable.minor !== "0" && (
                    <span className="text-xs text-muted-foreground">
                      {t("perDiem.taxable", { amount: formatMoneyValue(line.taxable) })}
                    </span>
                  )}
                </span>
                <span className="flex flex-col items-end tabular-nums">
                  <span>{formatMoneyValue(line.amount)}</span>
                  {line.original && (
                    <span className="text-xs text-muted-foreground">
                      {formatMoneyValue(line.original)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between border-t border-border pt-2 text-sm font-semibold tabular-nums">
            <span>{t("perDiem.total")}</span>
            <span>{formatMoneyValue(quote.total)}</span>
          </p>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        {values.placeId ? t("perDiem.rulesAbroad") : t("perDiem.rulesUk")}
      </p>
    </section>
  );
}

function shownTime(local: string): string {
  return local.replace("T", " ");
}
