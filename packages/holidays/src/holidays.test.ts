import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { findHolidayCalendar, listHolidayCountries, readHolidays } from ".";

describe("the United Kingdom", () => {
  const govUk = JSON.parse(
    readFileSync(new URL("../generate/gov-uk-dates.json", import.meta.url), "utf8"),
  ) as Record<string, Record<string, string>>;

  it.each(["GB-ENG", "GB-SCT", "GB-NIR"])("has GOV.UK's dates and names for %s", (calendar) => {
    const listed = Object.entries(govUk[calendar] ?? {}).map(([date, name]) => ({ date, name }));
    const lastDay = listed.at(-1)?.date ?? "";

    expect(readHolidays(calendar, "2019-01-01", lastDay)).toEqual(listed);
  });

  it("is picked by nation, never as a whole", () => {
    expect(country("GB")?.calendars).toEqual([
      { code: "GB-ENG", name: "England and Wales" },
      { code: "GB-NIR", name: "Northern Ireland" },
      { code: "GB-SCT", name: "Scotland" },
    ]);
    expect(findHolidayCalendar("GB")).toBeNull();
    expect(readHolidays("GB", "2027-01-01", "2027-12-31")).toEqual([]);
  });
});

describe("Germany in 2027", () => {
  const EVERYWHERE = [
    "2027-01-01", // New Year's Day
    "2027-03-26", // Good Friday
    "2027-03-29", // Easter Monday
    "2027-05-01", // Labour Day
    "2027-05-06", // Ascension Day
    "2027-05-17", // Whit Monday
    "2027-10-03", // German Unity Day
    "2027-12-25", // Christmas Day
    "2027-12-26", // Second day of Christmas
  ];
  const EPIPHANY = "2027-01-06";
  const WOMENS_DAY = "2027-03-08";
  const EASTER_SUNDAY = "2027-03-28";
  const WHIT_SUNDAY = "2027-05-16";
  const CORPUS_CHRISTI = "2027-05-27";
  const PEACE_FESTIVAL = "2027-08-08";
  const ASSUMPTION_DAY = "2027-08-15";
  const CHILDRENS_DAY = "2027-09-20";
  const REFORMATION_DAY = "2027-10-31";
  const ALL_SAINTS = "2027-11-01";
  const REPENTANCE_DAY = "2027-11-17";

  // Written by hand from the states' own holiday laws.
  it.each([
    ["DE", []],
    ["DE-BW", [EPIPHANY, CORPUS_CHRISTI, ALL_SAINTS]],
    ["DE-BY", [EPIPHANY, CORPUS_CHRISTI, ALL_SAINTS]],
    ["DE-BY-CATHOLIC", [EPIPHANY, CORPUS_CHRISTI, ASSUMPTION_DAY, ALL_SAINTS]],
    ["DE-BY-AUGSBURG", [EPIPHANY, CORPUS_CHRISTI, PEACE_FESTIVAL, ASSUMPTION_DAY, ALL_SAINTS]],
    ["DE-BE", [WOMENS_DAY]],
    ["DE-BB", [EASTER_SUNDAY, WHIT_SUNDAY, REFORMATION_DAY]],
    ["DE-HB", [REFORMATION_DAY]],
    ["DE-HH", [REFORMATION_DAY]],
    ["DE-HE", [CORPUS_CHRISTI]],
    ["DE-MV", [WOMENS_DAY, REFORMATION_DAY]],
    ["DE-NI", [REFORMATION_DAY]],
    ["DE-NW", [CORPUS_CHRISTI, ALL_SAINTS]],
    ["DE-RP", [CORPUS_CHRISTI, ALL_SAINTS]],
    ["DE-SL", [CORPUS_CHRISTI, ASSUMPTION_DAY, ALL_SAINTS]],
    ["DE-SN", [REFORMATION_DAY, REPENTANCE_DAY]],
    ["DE-ST", [EPIPHANY, REFORMATION_DAY]],
    ["DE-SH", [REFORMATION_DAY]],
    ["DE-TH", [CHILDRENS_DAY, REFORMATION_DAY]],
  ])("has the official dates of %s", (calendar, ownDays) => {
    const dates = readHolidays(calendar, "2027-01-01", "2027-12-31").map(({ date }) => date);

    expect(dates).toEqual([...EVERYWHERE, ...ownDays].sort());
  });
});

it("reads only the asked days, both ends included", () => {
  expect(readHolidays("DE-BE", "2027-03-08", "2027-03-26")).toEqual([
    { date: "2027-03-08", name: "Women’s Day" },
    { date: "2027-03-26", name: "Good Friday" },
  ]);
});

it("offers the whole country before its regions", () => {
  expect(country("DE")).toMatchObject({ name: "Germany" });
  expect(country("DE")?.calendars[0]).toEqual({ code: "DE", name: null });
  expect(findHolidayCalendar("DE-BY")).toEqual({
    country: country("DE"),
    calendar: { code: "DE-BY", name: "Bavaria" },
  });
});

it("has holidays this year for every calendar people can pick", () => {
  const year = new Date().getFullYear();
  const empty = listHolidayCountries()
    .flatMap(({ calendars }) => calendars)
    .filter(({ code }) => !readHolidays(code, `${year}-01-01`, `${year}-12-31`).length);

  expect(empty).toEqual([]);
});

it("lists a country without dates, with nothing to pick", () => {
  expect(country("UA")).toEqual({ code: "UA", name: "Ukraine", calendars: [] });
});

function country(code: string) {
  return listHolidayCountries().find((each) => each.code === code);
}
