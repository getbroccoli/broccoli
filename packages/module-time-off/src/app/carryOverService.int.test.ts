import {
  allowanceService,
  carryOverService,
  expect,
  OWNER,
  seedCarryOverEmployee,
  seedEmploymentEnd,
  signedIn,
  test,
} from "#test/support";

const comment = "Moved from our old system";

test("sets next year's carried days in December, and the new year does not add them again", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  const { allowanceId } = await person.card("2026-12-10");

  const card = await carryOverService(orm, { today: "2026-12-10" }).setCarriedOverDays(OWNER, {
    allowanceId: allowanceId!,
    leaveYear: "next_leave_year",
    days: 5.5,
    useBy: "2027-03-31",
    comment,
  });
  await person.nightlyJob("2027-01-01");

  expect(card).toMatchObject({
    remaining: 5.5,
    nextCarryOver: { days: 5.5, expiresOn: "2027-03-31" },
  });
  expect(await person.card("2027-01-01")).toMatchObject({
    carriedOver: 5.5,
    remaining: 33.5,
    carryOverExpiry: { days: 5.5, date: "2027-03-31" },
  });
  expect(await person.carryOverLines("2027-01-01")).toEqual([
    ["carried_over", 5.5, "2027-01-01", "carried_over_days_set"],
  ]);
});

test("the history names who set next year's carried days, and why, apart from the new year's days", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  const { allowanceId } = await person.card("2026-12-10");
  await carryOverService(orm, { today: "2026-12-10" }).setCarriedOverDays(OWNER, {
    allowanceId: allowanceId!,
    leaveYear: "next_leave_year",
    days: 5.5,
    useBy: null,
    comment,
  });
  const nextYearId = (await person.card("2027-01-01")).allowanceId!;

  const history = await allowanceService(orm, { today: "2027-01-01" }).readAllowanceHistory(OWNER, {
    allowanceIds: [nextYearId],
  });

  expect(history.get(nextYearId)).toMatchObject([
    { cause: "carried_over_days_set", amount: 5.5, balanceAfter: 33.5, comment },
    { cause: "daily_check", amount: 28, balanceAfter: 28, comment: null },
  ]);
});

test("replaces the days the policy carried, above its limit, and gives back expired ones", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  await person.nightlyJob("2027-01-01");
  await person.nightlyJob("2027-04-01");
  const { allowanceId } = await person.card("2027-04-02");

  const card = await carryOverService(orm, { today: "2027-04-02" }).setCarriedOverDays(OWNER, {
    allowanceId: allowanceId!,
    leaveYear: "current_leave_year",
    days: 12,
    useBy: "2027-06-30",
    comment,
  });

  expect(card).toMatchObject({
    carriedOver: 12,
    remaining: 40,
    carryOverExpiry: { days: 12, date: "2027-06-30" },
  });
});

test("0 days stops the policy from carrying any", async ({ orm, seed, transact }) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  const { allowanceId } = await person.card("2026-12-10");

  await carryOverService(orm, { today: "2026-12-10" }).setCarriedOverDays(OWNER, {
    allowanceId: allowanceId!,
    leaveYear: "next_leave_year",
    days: 0,
    useBy: null,
    comment,
  });
  await person.nightlyJob("2027-01-01");

  expect(await person.card("2027-01-01")).toMatchObject({ carriedOver: 0, remaining: 28 });
});

test("an opening balance leaves the person with exactly the days entered", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  const { allowanceId } = await person.card("2026-12-10");

  await carryOverService(orm, { today: "2026-12-10" }).setOpeningBalance(OWNER, {
    allowanceId: allowanceId!,
    daysLeft: 5.5,
    asOf: "2027-01-01",
    comment,
  });
  await person.nightlyJob("2027-01-01");

  expect(await person.card("2027-01-01")).toMatchObject({ carriedOver: 0, remaining: 5.5 });
  expect(await person.carryOverLines("2027-01-01")).toContainEqual([
    "opening_balance",
    -22.5,
    "2027-01-01",
    "opening_balance_set",
  ]);
});

test("an opening balance counts leave before its date and takes leave from then on", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  await person.nightlyJob("2027-01-01");
  await person.book("2027-01-01", "2027-02-10", "2027-02-11");
  await person.book("2027-01-01", "2027-07-05", "2027-07-07");
  const { allowanceId } = await person.card("2027-05-04");

  const card = await carryOverService(orm, { today: "2027-05-04" }).setOpeningBalance(OWNER, {
    allowanceId: allowanceId!,
    daysLeft: 10,
    asOf: "2027-05-04",
    comment,
  });

  expect(card).toMatchObject({ used: 5, carriedOver: 0, remaining: 7, carryOverExpiry: null });
});

test("a preview shows the leave year before and after, and saves nothing", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  const { allowanceId } = await person.card("2026-12-10");
  const service = carryOverService(orm, { today: "2026-12-10" });
  const leaveYear = { leaveYearStart: "2027-01-01", leaveYearEnd: "2027-12-31" };

  const carried = await service.previewCarriedOverDays(OWNER, {
    allowanceId: allowanceId!,
    leaveYear: "next_leave_year",
    days: 5.5,
    useBy: null,
  });
  const opening = await service.previewOpeningBalance(OWNER, {
    allowanceId: allowanceId!,
    daysLeft: -1,
    asOf: "2027-01-01",
  });

  expect(carried).toMatchObject({
    ...leaveYear,
    before: { remaining: 28 },
    after: { carriedOver: 5.5, remaining: 33.5 },
  });
  expect(opening).toMatchObject({
    ...leaveYear,
    before: { remaining: 28 },
    after: { remaining: -1 },
  });
  expect(await person.carryOverLines("2027-01-01")).toEqual([]);
});

test("a repeated request changes nothing, and one reused for other days is refused", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  const { allowanceId } = await person.card("2026-12-10");
  const service = carryOverService(orm, { today: "2026-12-10" });
  const input = {
    allowanceId: allowanceId!,
    daysLeft: 5.5,
    asOf: "2027-01-01",
    comment,
    requestId: crypto.randomUUID(),
  };
  await service.setOpeningBalance(OWNER, input);
  const lines = await person.carryOverLines("2027-01-01");

  await service.setOpeningBalance(OWNER, input);

  expect(await person.carryOverLines("2027-01-01")).toEqual(lines);
  await expect(service.setOpeningBalance(OWNER, { ...input, daysLeft: 6 })).rejects.toMatchObject({
    fieldErrors: [{ field: "requestId", code: "taken" }],
  });
});

test.for([
  { days: -1, useBy: null, errors: [{ field: "days", code: "out_of_range" }] },
  { days: 1.234, useBy: null, errors: [{ field: "days", code: "invalid" }] },
  { days: 5, useBy: "2027-02-30", errors: [{ field: "useBy", code: "invalid" }] },
  { days: 5, useBy: "2028-01-01", errors: [{ field: "useBy", code: "out_of_range" }] },
])(
  "refuses $days carried days until $useBy",
  async ({ days, useBy, errors }, { orm, seed, transact }) => {
    const person = await seedCarryOverEmployee(orm, seed, transact);
    const { allowanceId } = await person.card("2026-12-10");

    await expect(
      carryOverService(orm, { today: "2026-12-10" }).setCarriedOverDays(OWNER, {
        allowanceId: allowanceId!,
        leaveYear: "next_leave_year",
        days,
        useBy,
        comment,
      }),
    ).rejects.toMatchObject({ fieldErrors: errors });
  },
);

test.for(["2025-12-31", "2026-12-11", "2027-01-02"])(
  "refuses an opening balance as of %s",
  async (asOf, { orm, seed, transact }) => {
    const person = await seedCarryOverEmployee(orm, seed, transact);
    const { allowanceId } = await person.card("2026-12-10");

    await expect(
      carryOverService(orm, { today: "2026-12-10" }).setOpeningBalance(OWNER, {
        allowanceId: allowanceId!,
        daysLeft: 5,
        asOf,
        comment,
      }),
    ).rejects.toMatchObject({ fieldErrors: [{ field: "asOf", code: "out_of_range" }] });
  },
);

test("a leave year the person will not reach is refused on the field that asked for it", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  await seedEmploymentEnd(orm, person.employeeId, "2026-12-31");
  const { allowanceId } = await person.card("2026-12-10");
  const service = carryOverService(orm, { today: "2026-12-10" });

  await expect(
    service.setOpeningBalance(OWNER, {
      allowanceId: allowanceId!,
      daysLeft: 5,
      asOf: "2027-01-01",
      comment,
    }),
  ).rejects.toMatchObject({ fieldErrors: [{ field: "asOf", code: "invalid" }] });
  await expect(
    service.setCarriedOverDays(OWNER, {
      allowanceId: allowanceId!,
      leaveYear: "next_leave_year",
      days: 5,
      useBy: null,
      comment,
    }),
  ).rejects.toMatchObject({ fieldErrors: [{ field: "leaveYear", code: "invalid" }] });
});

test("only someone who may update the person's time off sets or previews their balance", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  const { allowanceId } = await person.card("2026-12-10");
  const service = carryOverService(orm, { today: "2026-12-10" });
  const employee = signedIn(orm, { employeeId: person.employeeId, profiles: ["EMPLOYEE"] });
  const input = { allowanceId: allowanceId!, daysLeft: 5, asOf: "2027-01-01", comment };

  await expect(service.setOpeningBalance(employee, input)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(service.previewOpeningBalance(employee, input)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});
