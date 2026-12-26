import { useState } from "react";

import { HolidayCountriesDocument, type HolidayCountriesQuery } from "../__generated__/graphql";
import { t } from "../copy";
import { useQuery } from "../data";
import { SearchablePicker } from "./SearchablePicker";

type Props = {
  /** The code of the calendar picked, such as `GB-ENG`; null while none is. */
  value: string | null;
  onChange: (calendar: string) => void;
  /** What the calendar is for, such as "Public holidays for London". */
  label: string;
  disabled?: boolean;
};

/**
 * Picks whose public holidays apply: a country, then a region where the country has them. A country
 * picks its first calendar at once, so the choice is complete at every step.
 */
export function HolidayCalendarPicker({ value, onChange, label, disabled }: Props) {
  const [open, setOpen] = useState<"country" | "region" | null>(null);
  const { data, error } = useQuery(HolidayCountriesDocument, { fetchPolicy: "cache-first" });
  const countries = data?.holidayCountries ?? [];
  const country = countries.find(({ calendars }) => calendars.some(({ code }) => code === value));
  const empty = error ? t("holidays.picker.failed") : t("holidays.picker.loading");

  const pickCountry = (code: string) => {
    const calendars = countries.find((option) => option.code === code)!.calendars;
    if (code !== country?.code) onChange(calendars[0]!.code);
    setOpen(calendars.length > 1 ? "region" : null);
  };

  return (
    <div role="group" aria-label={label} className="flex w-full flex-wrap gap-2 sm:w-90">
      <SearchablePicker
        label={t("holidays.picker.country")}
        text={country?.name ?? (data && !value ? t("holidays.picker.chooseCountry") : empty)}
        selected={country?.code ?? null}
        options={countries.map(({ code, name, calendars }) => ({
          id: code,
          name,
          unavailable: calendars.length === 0 ? t("holidays.picker.noData") : undefined,
        }))}
        noOptions={data ? t("holidays.picker.noMatch") : empty}
        open={open === "country"}
        onOpenChange={(next) => setOpen(next ? "country" : null)}
        onPick={pickCountry}
        disabled={disabled}
      />
      {country && country.calendars.length > 1 && (
        <SearchablePicker
          label={t("holidays.picker.region")}
          text={regionName(country.calendars.find(({ code }) => code === value)!)}
          selected={value}
          options={country.calendars.map((calendar) => ({
            id: calendar.code,
            name: regionName(calendar),
          }))}
          noOptions={t("holidays.picker.noMatch")}
          open={open === "region"}
          onOpenChange={(next) => setOpen(next ? "region" : null)}
          onPick={(code) => {
            onChange(code);
            setOpen(null);
          }}
          disabled={disabled}
        />
      )}
    </div>
  );
}

type Calendar = HolidayCountriesQuery["holidayCountries"][number]["calendars"][number];

/** A region's name; the calendar of the whole country has none of its own. */
function regionName({ name }: Pick<Calendar, "name">): string {
  return name ?? t("holidays.picker.wholeCountry");
}
