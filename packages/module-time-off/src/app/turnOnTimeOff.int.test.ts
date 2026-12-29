import {
  expect,
  readWorkingPatterns,
  OWNER,
  readAllowances,
  readTermsPolicies,
  readTimeOffTerms,
  scotlandTimeOffSetup,
  SETUP_HOLDER,
  test,
  timeOffService,
  termsService,
  workingPatternService,
} from "#test/support";

test("a Scotland default gives people without a location Scotland's calendar on the seeded week", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee({ startDate: "2025-01-01" });
  const input = scotlandTimeOffSetup();
  input.defaultBankHolidayCalendar = "GB-SCT";
  input.terms = [{ ...input.terms[1]!, workingWeek: "monday_to_friday_7_5_hours" }];
  input.locationTerms = [];

  const result = await transact((tx) => timeOffService(orm).turnOnTimeOff(OWNER, tx, input));

  expect(result.createdPatternIds).toEqual([]);
  expect(await readTimeOffTerms(orm)).toMatchObject([
    {
      id: await seed.defaultTermsId(),
      key: "default_terms",
      name: "Scotland",
    },
  ]);
  const weeks = await workingPatternService(orm).readWorkingWeeks(OWNER, {
    employeeIds: [employee.id],
    from: "2026-01-01",
    until: "2026-12-31",
  });
  expect(weeks.get(employee.id)).toMatchObject([
    { minutes: [450, 450, 450, 450, 450, 0, 0], bankHolidayCalendar: "GB-SCT" },
  ]);
});

test("turning time off on takes Annual leave defaults from the default nation and leaves other types not counting", async ({
  orm,
  transact,
}) => {
  const input = scotlandTimeOffSetup();
  input.defaultBankHolidayCalendar = "GB-SCT";
  input.locationTerms = [];
  const service = timeOffService(orm);

  await transact((tx) => service.turnOnTimeOff(OWNER, tx, input));

  const { timeOffTypes } = await service.listTimeOffTypes(OWNER);
  expect(
    timeOffTypes.map(({ timeOffType }) => ({
      typeKey: timeOffType.typeKey,
      defaultRules: timeOffType.defaultRules,
    })),
  ).toEqual([
    {
      typeKey: "annual_leave",
      defaultRules: {
        balance: "balance_from_allowance",
        entitlementDays: 25,
        bankHolidays: "bank_holidays_on_top_of_allowance",
      },
    },
    ...["sickness", "family_leave", "other"].map((typeKey) => ({
      typeKey,
      defaultRules: { balance: "no_balance", entitlementDays: null, bankHolidays: null },
    })),
  ]);
});

test("turning time off on twice refuses the second choice and keeps the first", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee({ startDate: "2025-01-01" });
  const service = timeOffService(orm);
  const input = scotlandTimeOffSetup();
  await transact((tx) => service.turnOnTimeOff(OWNER, tx, input));
  const termsBefore = await readTimeOffTerms(orm);
  const patternsBefore = await readWorkingPatterns(orm);
  const policiesBefore = await Promise.all(termsBefore.map(({ id }) => readTermsPolicies(orm, id)));
  const allowancesBefore = await readAllowances(orm, employee.id);
  input.terms[0]!.workingWeek = "monday_to_friday_8_hours";

  await expect(transact((tx) => service.turnOnTimeOff(OWNER, tx, input))).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Time off is already on.",
  });

  expect(await readTimeOffTerms(orm)).toEqual(termsBefore);
  expect(await readWorkingPatterns(orm)).toEqual(patternsBefore);
  expect(await Promise.all(termsBefore.map(({ id }) => readTermsPolicies(orm, id)))).toEqual(
    policiesBefore,
  );
  expect(await readAllowances(orm, employee.id)).toEqual(allowancesBefore);
});

test.for([
  ["monday_to_friday_8_hours", 480],
  ["monday_to_friday_7_hours", 420],
] as const)(
  "England and Wales on %s puts the default terms' own pattern on that week",
  async ([workingWeek, minutes], { orm, seed, transact }) => {
    const input = scotlandTimeOffSetup();
    input.terms = [{ ...input.terms[0]!, workingWeek }];
    input.locationTerms = [];

    const result = await transact((tx) => timeOffService(orm).turnOnTimeOff(OWNER, tx, input));

    expect(result).toMatchObject({
      termsIds: [await seed.defaultTermsId()],
      createdPatternIds: [],
    });
    const current = await termsService(orm).readTerms(OWNER, await seed.defaultTermsId());
    expect(current!.workingWeek[0]!.version).toMatchObject({
      status: "published",
      minutes: [minutes, minutes, minutes, minutes, minutes, 0, 0],
      bankHolidayCalendar: "GB-ENG",
    });
  },
);

test("the setup holder can turn time off on with the seeded week", async ({
  orm,
  seed,
  transact,
}) => {
  await seed.setupStep("owner");
  const input = scotlandTimeOffSetup();
  input.terms = [input.terms[0]!];
  input.locationTerms = [];
  const before = await termsService(orm).readTerms(OWNER, await seed.defaultTermsId());

  const result = await transact((tx) => timeOffService(orm).turnOnTimeOff(SETUP_HOLDER, tx, input));

  expect(result).toEqual({
    termsIds: [await seed.defaultTermsId()],
    createdPatternIds: [],
    allowancesCreated: 0,
    linesAppended: 0,
  });
  const after = await termsService(orm).readTerms(OWNER, await seed.defaultTermsId());
  expect(after!.workingWeek[0]!.version).toMatchObject({
    minutes: before!.workingWeek[0]!.version.minutes,
    bankHolidayCalendar: before!.workingWeek[0]!.version.bankHolidayCalendar,
  });
  expect(await readTermsPolicies(orm, await seed.defaultTermsId())).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ typeKey: "annual_leave", entitlementDays: 28 }),
      expect.objectContaining({ typeKey: "sickness", balance: "no_balance" }),
      expect.objectContaining({ typeKey: "family_leave", balance: "no_balance" }),
      expect.objectContaining({ typeKey: "other", balance: "no_balance" }),
    ]),
  );
});

test("Northern Ireland gets its own pattern and terms in the requested order", async ({
  orm,
  seed,
  transact,
}) => {
  const input = scotlandTimeOffSetup();
  input.terms = [{ ...input.terms[0]!, bankHolidayCalendar: "GB-NIR" }, input.terms[0]!];
  input.locationTerms = [];

  const result = await transact((tx) => timeOffService(orm).turnOnTimeOff(OWNER, tx, input));

  const terms = await readTimeOffTerms(orm);
  const northernIreland = terms.find(({ name }) => name === "Northern Ireland")!;
  expect(result.termsIds).toEqual([northernIreland.id, await seed.defaultTermsId()]);
  const current = await termsService(orm).readTerms(OWNER, northernIreland.id);
  expect(current!.workingWeek[0]!.version).toMatchObject({
    workingPatternId: result.createdPatternIds[0],
    status: "published",
    minutes: [450, 450, 450, 450, 450, 0, 0],
    bankHolidayCalendar: "GB-NIR",
  });
});

test("a Berlin default gives its people 25 days with none added for public holidays", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee({ startDate: "2025-01-01" });

  await transact((tx) =>
    timeOffService(orm).turnOnTimeOff(OWNER, tx, {
      terms: [
        {
          bankHolidayCalendar: "DE-BE",
          workingWeek: "monday_to_friday_8_hours",
          annualLeavePolicyKey: "uk_25_days_plus_bank_holidays",
        },
      ],
      locationTerms: [],
      defaultBankHolidayCalendar: "DE-BE",
    }),
  );

  expect(await readTimeOffTerms(orm)).toMatchObject([{ name: "Germany – Berlin" }]);
  const allowances = await readAllowances(orm, employee.id);
  expect(allowances.length).toBeGreaterThan(0);
  for (const { lines } of allowances) {
    expect(lines.map(({ kind, amount }) => [kind, Number(amount)])).toEqual([
      ["entitlement_grant", 25],
    ]);
  }
});
