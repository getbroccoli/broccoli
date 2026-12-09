import { BANK_HOLIDAY_CALENDARS } from "@getbroccoli/sdk/bankHolidays";

import { bankHolidayService, calendarDate, expect, OWNER, test } from "#test/support";

import { createBankHolidayService } from "./bankHolidayService";
import { createStaticBankHolidaySource, type BankHolidaySource } from "./bankHolidaySource";

test("England and Wales has its eight named bank holidays in 2026", async () => {
  const holidays = await bankHolidayService().read(OWNER, {
    calendars: ["england_and_wales"],
    from: "2026-01-01",
    until: "2026-12-31",
  });

  expect(holidays.get("england_and_wales")).toEqual([
    { date: "2026-01-01", name: "New Year’s Day" },
    { date: "2026-04-03", name: "Good Friday" },
    { date: "2026-04-06", name: "Easter Monday" },
    { date: "2026-05-04", name: "Early May bank holiday" },
    { date: "2026-05-25", name: "Spring bank holiday" },
    { date: "2026-08-31", name: "Summer bank holiday" },
    { date: "2026-12-25", name: "Christmas Day" },
    { date: "2026-12-28", name: "Boxing Day" },
  ]);
});

test("Scotland has its ten bank holidays in 2026", async () => {
  const holidays = await bankHolidayService().read(OWNER, {
    calendars: ["scotland"],
    from: "2026-01-01",
    until: "2026-12-31",
  });

  expect(holidays.get("scotland")?.map(({ date }) => date)).toEqual([
    "2026-01-01",
    "2026-01-02",
    "2026-04-03",
    "2026-05-04",
    "2026-05-25",
    "2026-06-15",
    "2026-08-03",
    "2026-11-30",
    "2026-12-25",
    "2026-12-28",
  ]);
});

test("bank holiday reads include both period bounds and exclude dates outside them", async () => {
  const holidays = await bankHolidayService().read(OWNER, {
    calendars: ["england_and_wales"],
    from: "2026-04-03",
    until: "2026-04-06",
  });

  expect(holidays.get("england_and_wales")).toEqual([
    { date: "2026-04-03", name: "Good Friday" },
    { date: "2026-04-06", name: "Easter Monday" },
  ]);
});

test("bank holidays of several calendars come back by calendar", async () => {
  const holidays = await bankHolidayService().read(OWNER, {
    calendars: ["scotland", "england_and_wales"],
    from: "2026-01-01",
    until: "2026-01-02",
  });

  expect(holidays).toEqual(
    new Map([
      [
        "scotland",
        [
          { date: "2026-01-01", name: "New Year’s Day" },
          { date: "2026-01-02", name: "2nd January" },
        ],
      ],
      ["england_and_wales", [{ date: "2026-01-01", name: "New Year’s Day" }]],
    ]),
  );
});

test("bank holiday reads refuse an invalid start date", async () => {
  await expect(
    bankHolidayService().read(OWNER, {
      calendars: ["england_and_wales"],
      from: "2026-02-30",
      until: "2026-12-31",
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "from", code: "invalid" }],
  });
});

test("a calendar requested twice returns its holidays once", async () => {
  const holidays = await bankHolidayService().read(OWNER, {
    calendars: ["scotland", "scotland"],
    from: "2026-01-02",
    until: "2026-01-02",
  });

  expect(holidays).toEqual(new Map([["scotland", [{ date: "2026-01-02", name: "2nd January" }]]]));
});

test("reading one calendar or all three takes one source call for each read", async () => {
  const source = createStaticBankHolidaySource();
  let calls = 0;
  const bankHolidaySource: BankHolidaySource = {
    getCalendars(...args) {
      calls++;
      return source.getCalendars(...args);
    },
  };
  const holidays = createBankHolidayService({ bankHolidaySource });
  const year = { from: calendarDate("2026-01-01"), until: calendarDate("2026-12-31") };
  const expected = await source.getCalendars(BANK_HOLIDAY_CALENDARS, year.from, year.until);

  const one = await holidays.read(OWNER, { calendars: ["england_and_wales"], ...year });
  expect(calls).toBe(1);
  const all = await holidays.read(OWNER, { calendars: BANK_HOLIDAY_CALENDARS, ...year });

  expect(calls).toBe(2);
  expect(one).toEqual(new Map([["england_and_wales", expected.get("england_and_wales")]]));
  expect(all).toEqual(expected);
});
