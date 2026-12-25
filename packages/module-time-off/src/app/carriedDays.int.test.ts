import {
  expect,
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
])("carries $carried days when the policy $rule", async (
  { left, carryOver, carried },
  { orm, seed, transact },
) => {
  const person = await seedCarryOverEmployee(orm, seed, transact, { left, carryOver });

  await person.nightlyJob("2027-01-01");

  expect(await person.card("2027-01-01")).toMatchObject({
    carriedOver: carried,
    remaining: 28 + carried,
  });
  expect(await person.carryOverLines("2027-01-01")).toHaveLength(carried === 0 ? 0 : 1);
});

test("does not carry days on again when their last day was the leave year's last", async ({
  orm,
  seed,
  transact,
}) => {
  const person = await seedCarryOverEmployee(orm, seed, transact, {
    carryOver: { maxDays: null, useBy: { month: 12, day: 31 } },
  });
  await person.nightlyJob("2027-01-01");

  await person.nightlyJob("2028-01-01");

  // The 28 days of 2027, not the 5.5 that came from 2026.
  expect((await person.card("2028-01-01")).carriedOver).toBe(28);
});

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
