import {
  expect,
  OWNER,
  signedIn,
  test,
  workingPatternService,
  seedWorkingPattern,
  seedOwnWeek,
  termsPublishService,
  termsService,
} from "#test/support";

test("assigning a Scotland pattern changes the calendar from its date despite identical hours", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee();
  const patterns = workingPatternService(orm);
  const pattern = await seedWorkingPattern(orm, {
    name: "Standard Scotland",
    minutes: [450, 450, 450, 450, 450, 0, 0],
    bankHolidayCalendar: "GB-SCT",
  });
  await seedOwnWeek(orm, {
    employeeId: employee.id,
    versionId: pattern.versionId,
    startDate: "2026-07-01",
  });

  const weeks = await patterns.readWorkingWeeks(OWNER, {
    employeeIds: [employee.id],
    from: "2026-01-01",
    until: "2026-12-31",
  });

  expect(weeks.get(employee.id)).toEqual([
    {
      startDate: "2026-01-01",
      minutes: [450, 450, 450, 450, 450, 0, 0],
      bankHolidayCalendar: "GB-ENG",
    },
    {
      startDate: "2026-07-01",
      minutes: [450, 450, 450, 450, 450, 0, 0],
      bankHolidayCalendar: "GB-SCT",
    },
  ]);
});

test("changing only a pattern's calendar starts a new working week from its date", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee();
  const patterns = workingPatternService(orm);
  const termsId = await seed.defaultTermsId();
  const draft = await patterns.saveWorkingPattern(OWNER, {
    termsId,
    minutes: [450, 450, 450, 450, 450, 0, 0],
    bankHolidayCalendar: "GB-SCT",
  });
  await termsPublishService(orm).publishTerms(OWNER, {
    termsId,
    versions: [{ id: draft.id, revision: draft.revision }],
    startDate: "2026-07-01",
    owners: [{ termsId }],
  });

  const weeks = await patterns.readWorkingWeeks(OWNER, {
    employeeIds: [employee.id],
    from: "2026-01-01",
    until: "2026-12-31",
  });

  expect(weeks.get(employee.id)).toEqual([
    {
      startDate: "2026-01-01",
      minutes: [450, 450, 450, 450, 450, 0, 0],
      bankHolidayCalendar: "GB-ENG",
    },
    {
      startDate: "2026-07-01",
      minutes: [450, 450, 450, 450, 450, 0, 0],
      bankHolidayCalendar: "GB-SCT",
    },
  ]);
});

test("a viewer's holiday calendar is their own week's today, and the default terms' without one", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee();
  const berlin = await seedWorkingPattern(orm, {
    name: "Berlin",
    minutes: [450, 450, 450, 450, 450, 0, 0],
    bankHolidayCalendar: "DE-BE",
  });
  await seedOwnWeek(orm, {
    employeeId: employee.id,
    versionId: berlin.versionId,
    startDate: "2026-07-01",
  });
  const calendarOn = (today: string, employeeId: string | null) =>
    workingPatternService(orm, { today }).readMyHolidayCalendar(
      signedIn(orm, { employeeId, grants: [] }),
    );

  expect(await calendarOn("2026-06-30", employee.id)).toBe("GB-ENG");
  expect(await calendarOn("2026-07-01", employee.id)).toBe("DE-BE");
  expect(await calendarOn("2026-07-01", null)).toBe("GB-ENG");
});

test("new terms take any calendar with dates and refuse the others", async ({ orm }) => {
  const terms = termsService(orm);

  await expect(
    terms.createTerms(OWNER, { name: "Munich", bankHolidayCalendar: "DE-BY" }),
  ).resolves.toMatchObject({ name: "Munich" });
  for (const bankHolidayCalendar of ["DE-XX", "UA"]) {
    await expect(
      terms.createTerms(OWNER, { name: "Nowhere", bankHolidayCalendar }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  }
});
