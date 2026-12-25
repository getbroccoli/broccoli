import { readdirSync, readFileSync } from "node:fs";

/** A country and the calendars to pick from; it has none when its dates are not known yet. */
export interface HolidayCountry {
  /** Two letters, such as `DE`. */
  code: string;
  name: string;
  calendars: readonly HolidayCalendar[];
}

/** The public holidays of a region, or of the whole country. */
export interface HolidayCalendar {
  /** Such as `DE-BY`, or `DE` for the whole country. Published codes never change. */
  code: string;
  /** The region's name; null for the whole country. */
  name: string | null;
}

export interface Holiday {
  /** `YYYY-MM-DD`. */
  date: string;
  name: string;
}

/** Every country by name. */
export function listHolidayCountries(): readonly HolidayCountry[] {
  countries ??= [...readCountryFiles().values()]
    .map(({ code, calendars }) => ({ code, name: countryName(code), calendars }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
  return countries;
}

export function findHolidayCalendar(
  code: string,
): { country: HolidayCountry; calendar: HolidayCalendar } | null {
  const country = listHolidayCountries().find((each) => each.code === countryCodeOf(code));
  const calendar = country?.calendars.find((each) => each.code === code);
  return country && calendar ? { country, calendar } : null;
}

/** The calendar's holidays from `from` to `until` inclusive, oldest first; none for an unknown code. */
export function readHolidays(calendar: string, from: string, until: string): Holiday[] {
  const country = readCountryFiles().get(countryCodeOf(calendar));
  if (!country?.calendars.some(({ code }) => code === calendar)) {
    return [];
  }
  return country.days
    .filter(([date]) => date >= from && date <= until)
    .filter(([, , calendars]) => !calendars || calendars.includes(calendar))
    .map(([date, name]) => ({ date, name }));
}

interface CountryFile {
  code: string;
  calendars: HolidayCalendar[];
  /** Date, name and the calendars that have it; every calendar when they are left out. */
  days: [date: string, name: string, calendars?: string[]][];
}

const DATA = new URL("../data/", import.meta.url);

let countryFiles: ReadonlyMap<string, CountryFile> | undefined;
let countries: readonly HolidayCountry[] | undefined;

function readCountryFiles(): ReadonlyMap<string, CountryFile> {
  countryFiles ??= new Map(
    readdirSync(DATA)
      .filter((file) => file.endsWith(".holidays.json"))
      .map((file) => JSON.parse(readFileSync(new URL(file, DATA), "utf8")) as CountryFile)
      .map((country) => [country.code, country]),
  );
  return countryFiles;
}

function countryCodeOf(calendar: string): string {
  return calendar.slice(0, 2);
}

function countryName(code: string): string {
  return new Intl.DisplayNames("en-GB", { type: "region" }).of(code) ?? code;
}
