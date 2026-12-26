import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import { bankHolidayService, EMPLOYEE, expect, OWNER, SETUP_HOLDER, test } from "#test/support";

test("England and Wales has its eight named bank holidays in 2026", async () => {
  const holidays = await bankHolidayService().read(OWNER, {
    calendars: ["GB-ENG"],
    from: "2026-01-01",
    until: "2026-12-31",
  });

  expect(holidays.get("GB-ENG")).toEqual([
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
    calendars: ["GB-SCT"],
    from: "2026-01-01",
    until: "2026-12-31",
  });

  expect(holidays.get("GB-SCT")?.map(({ date }) => date)).toEqual([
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
    calendars: ["GB-ENG"],
    from: "2026-04-03",
    until: "2026-04-06",
  });

  expect(holidays.get("GB-ENG")).toEqual([
    { date: "2026-04-03", name: "Good Friday" },
    { date: "2026-04-06", name: "Easter Monday" },
  ]);
});

test("bank holidays of several calendars come back by calendar", async () => {
  const holidays = await bankHolidayService().read(OWNER, {
    calendars: ["GB-SCT", "GB-ENG"],
    from: "2026-01-01",
    until: "2026-01-02",
  });

  expect(holidays).toEqual(
    new Map([
      [
        "GB-SCT",
        [
          { date: "2026-01-01", name: "New Year’s Day" },
          { date: "2026-01-02", name: "2nd January" },
        ],
      ],
      ["GB-ENG", [{ date: "2026-01-01", name: "New Year’s Day" }]],
    ]),
  );
});

test("bank holiday reads refuse an invalid start date", async () => {
  await expect(
    bankHolidayService().read(OWNER, {
      calendars: ["GB-ENG"],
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
    calendars: ["GB-SCT", "GB-SCT"],
    from: "2026-01-02",
    until: "2026-01-02",
  });

  expect(holidays).toEqual(new Map([["GB-SCT", [{ date: "2026-01-02", name: "2nd January" }]]]));
});

test("Bavaria has Epiphany and the whole of Germany does not", async () => {
  const holidays = await bankHolidayService().read(OWNER, {
    calendars: ["DE-BY", "DE"],
    from: "2027-01-02",
    until: "2027-01-31",
  });

  expect(holidays).toEqual(
    new Map([
      ["DE-BY", [{ date: "2027-01-06", name: "Epiphany" }]],
      ["DE", []],
    ]),
  );
});

test("a module asking by an earlier name gets the holidays under that name", async () => {
  const holidays = await bankHolidayService().read(OWNER, {
    calendars: ["scotland"],
    from: "2026-01-02",
    until: "2026-01-02",
  });

  expect(holidays).toEqual(new Map([["scotland", [{ date: "2026-01-02", name: "2nd January" }]]]));
});

test.each(["GB-WLS", "XX", "UA"])("a calendar without dates is refused: %s", (calendar) => {
  expect(() => bankHolidayService().readYear(EMPLOYEE, { calendar, year: 2027 })).toThrow(
    expect.objectContaining({ fieldErrors: [{ field: "calendar", code: "invalid" }] }) as Error,
  );
});

test("a year reads whole, and one past the data is empty", () => {
  const holidays = bankHolidayService();

  const known = holidays.readYear(EMPLOYEE, { calendar: "GB-ENG", year: 2027 });
  expect([known.at(0)?.date, known.at(-1)?.date]).toEqual(["2027-01-01", "2027-12-28"]);
  expect(holidays.readYear(EMPLOYEE, { calendar: "GB-ENG", year: 2099 })).toEqual([]);
});

test("the setup session reads the countries before anyone can sign in", () => {
  const countries = bankHolidayService().listCountries(SETUP_HOLDER);

  expect(countries.find(({ code }) => code === "GB")?.calendars).toEqual([
    { code: "GB-ENG", name: "England and Wales" },
    { code: "GB-NIR", name: "Northern Ireland" },
    { code: "GB-SCT", name: "Scotland" },
  ]);
  const visitor = PrincipalSecurityContext.publicVisitor({
    visitorId: "v",
    processId: "example/form",
  });
  expect(() => bankHolidayService().listCountries(visitor)).toThrow();
});
