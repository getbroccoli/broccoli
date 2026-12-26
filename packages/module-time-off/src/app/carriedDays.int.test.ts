import {
  allowanceService,
  bookTimeOffService,
  expect,
  OWNER,
  seedCarryOverEmployee,
  test,
  TEN_DAYS_UNTIL_MARCH,
} from "#test/support";

test("carries unused days into the next leave year and takes back the ones not used in time", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);

  await person.nightlyJob("2027-01-01");
  expect(await person.card("2027-01-01")).toMatchObject({
    entitlement: 36,
    carriedOver: 5.5,
    remaining: 33.5,
  });

  await person.book("2027-02-01", "2027-02-10", "2027-02-11");
  await person.nightlyJob("2027-03-31");
  expect((await person.card("2027-03-31")).remaining).toBe(31.5);

  await person.nightlyJob("2027-04-01");
  await person.nightlyJob("2027-04-01");
  expect(await person.card("2027-04-01")).toMatchObject({ carriedOver: 2, remaining: 28 });
  expect(await person.carryOverLines("2027-01-01")).toEqual([
    ["carried_over", 5.5, "2027-01-01", "days_carried_over"],
    ["carry_over_expired", -3.5, "2027-04-01", "carried_over_days_expired"],
  ]);
});

test.for([
  { rule: "carries nothing", left: 5.5, carryOver: { maxDays: 0, useBy: null }, carried: 0 },
  { rule: "caps the days", left: 12, carryOver: TEN_DAYS_UNTIL_MARCH, carried: 10 },
  { rule: "has no limit", left: 12, carryOver: { maxDays: null, useBy: null }, carried: 12 },
  { rule: "meets a balance below zero", left: -3, carryOver: TEN_DAYS_UNTIL_MARCH, carried: 0 },
])(
  "carries $carried days when the policy $rule",
  async ({ left, carryOver, carried }, { orm, seed, transact }) => {
    const person = await seedCarryOverEmployee(orm, seed, transact, { left, carryOver });

    await person.nightlyJob("2027-01-01");

    expect(await person.card("2027-01-01")).toMatchObject({
      carriedOver: carried,
      remaining: 28 + carried,
    });
    expect(await person.carryOverLines("2027-01-01")).toHaveLength(carried === 0 ? 0 : 1);
  },
);

test.for([
  { useBy: { month: 12, day: 31 }, runs: ["2027-01-01"], when: "was the leave year's last" },
  { useBy: { month: 12, day: 30 }, runs: ["2027-01-01"], when: "passed without a nightly run" },
  { useBy: { month: 3, day: 31 }, runs: ["2027-01-01", "2027-04-01"], when: "passed in spring" },
])(
  "does not carry days on again when their last day $when",
  async ({ useBy, runs }, { orm, seed, transact }) => {
    const person = await seedCarryOverEmployee(orm, seed, transact, {
      carryOver: { maxDays: null, useBy },
    });
    for (const day of runs) {
      await person.nightlyJob(day);
    }

    await person.nightlyJob("2028-01-01");

    // The 28 days of 2027, not the 5.5 that came from 2026.
    expect((await person.card("2028-01-01")).carriedOver).toBe(28);
  },
);

test("carries over at the turn of a leave year that starts on 1 April", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact, {
    leaveYear: { kind: "leave_year_from_fixed_date", month: 4, day: 1 },
    carryOver: { maxDays: 10, useBy: { month: 6, day: 30 } },
  });
  await person.nightlyJob("2027-03-31");
  expect(await person.carryOverLines("2027-04-01")).toEqual([]);

  await person.nightlyJob("2027-04-01");
  await person.nightlyJob("2027-07-01");

  expect(await person.carryOverLines("2027-04-01")).toEqual([
    ["carried_over", 5.5, "2027-04-01", "days_carried_over"],
    ["carry_over_expired", -5.5, "2027-07-01", "carried_over_days_expired"],
  ]);
});

test.for([
  {
    leaveYear: { kind: "leave_year_from_fixed_date", month: 4, day: 1 } as const,
    startDate: "2025-01-01",
    newYear: "2027-04-01",
    lastDay: "2028-03-31",
  },
  {
    leaveYear: { kind: "leave_year_from_employee_start_date" } as const,
    startDate: "2025-07-15",
    newYear: "2026-07-15",
    lastDay: "2027-03-31",
  },
])(
  "carries days into the leave year starting $newYear until $lastDay",
  async ({ leaveYear, startDate, newYear, lastDay }, { orm, seed, transact }) => {
    const person = await seedCarryOverEmployee(orm, seed, transact, { leaveYear, startDate });

    await person.nightlyJob(newYear);

    expect(await person.card(newYear)).toMatchObject({
      periodStart: newYear,
      carriedOver: 5.5,
      carryOverExpiry: { days: 5.5, date: lastDay },
    });
  },
);

test("cancelling leave taken from carried days after they expired gives nothing back", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  await person.nightlyJob("2027-01-01");
  const { id: timeOffId } = await person.book("2027-01-01", "2027-02-10", "2027-02-11");
  await person.nightlyJob("2027-04-01");
  expect(await person.card("2027-04-02")).toMatchObject({ carriedOver: 2, remaining: 28 });

  await bookTimeOffService(orm, { today: "2027-04-02" }).cancelTimeOff(OWNER, { timeOffId });

  expect(await person.card("2027-04-02")).toMatchObject({
    carriedOver: 0,
    remaining: 28,
    // The date stays, so an admin who changes the days starts from it.
    carryOverExpiry: { days: 0, date: "2027-03-31" },
  });
});

test("a preview of leave from before carried days expired starts from the days left now", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  await person.nightlyJob("2027-01-01");
  await person.nightlyJob("2027-04-01");

  const preview = await bookTimeOffService(orm, { today: "2027-04-02" }).previewBooking(OWNER, {
    employeeId: person.employeeId,
    timeOffTypeId: person.timeOffTypeId,
    startDate: "2027-02-10",
    endDate: "2027-02-11",
  });

  // The two days come out of the carried ones, so none of the 28 go.
  expect(preview.balances).toMatchObject([
    { remainingBefore: 28, remainingAfter: 28, usedBefore: 0, usedAfter: 2 },
  ]);
});

test("the history shows days carried over and expired, each with the total left", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact);
  await person.nightlyJob("2027-01-01");
  await person.nightlyJob("2027-04-01");
  const allowanceId = (await person.card("2027-04-01")).allowanceId!;

  const history = await allowanceService(orm, { today: "2027-04-01" }).readAllowanceHistory(OWNER, {
    allowanceIds: [allowanceId],
  });

  expect(history.get(allowanceId)!.slice(0, 2)).toMatchObject([
    {
      cause: "carried_over_days_expired",
      amount: -5.5,
      balanceAfter: 28,
      carriedOverAfter: 0,
    },
    { cause: "days_carried_over", amount: 5.5, balanceAfter: 33.5, carriedOverAfter: 5.5 },
  ]);
});
