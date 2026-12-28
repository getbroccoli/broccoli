import type { Orm, Transact } from "@getbroccoli/sdk/db";

import {
  carryOverService,
  employeeServices,
  expect,
  OWNER,
  readAllowances,
  seedCarryOverEmployee,
  test,
  type TestSeed,
  transactWithTimeOffEvents,
  whosOutService,
} from "#test/support";

test("recording a June departure in January corrects the ended year's allowance", async ({
  orm,
  seed,
  transact,
}) => {
  const sam = await samWithCarryOver(orm, seed, transact);
  await sam.nightlyJob("2027-01-01");

  await sam.changeEndDate("2026-06-30");

  // 18 days through June less five bank holidays and eight days already used.
  expect((await sam.endedYear()).total).toBe(5);
});

test("nothing carries into a year Sam never worked in, even with days left", async ({
  orm,
  seed,
  transact,
}) => {
  const sam = await samWithCarryOver(orm, seed, transact);
  await sam.nightlyJob("2027-01-01");
  expect(await sam.carriedDays()).toBe(10);

  await sam.changeEndDate("2026-06-30");

  expect(await sam.carriedDays()).toBe(0);
});

test("clearing a backdated departure restores both years' balances", async ({
  orm,
  seed,
  transact,
}) => {
  const sam = await samWithCarryOver(orm, seed, transact);
  await sam.nightlyJob("2027-01-01");
  const before = await sam.balances();
  await sam.changeEndDate("2026-06-30");
  expect.soft(await sam.balances()).toEqual({ left: 5, carried: 0 });

  await sam.changeEndDate(null);

  expect(await sam.balances()).toEqual(before);
});

test("clearing a June departure in January restores the full year and its carry-over", async ({
  orm,
  seed,
  transact,
}) => {
  const sam = await samWithCarryOver(orm, seed, transact);
  await sam.changeEndDate("2026-06-30", "2026-06-01");
  expect((await sam.endedYear()).total).toBe(5);
  await sam.nightlyJob("2027-01-01");

  await sam.changeEndDate(null);

  expect(await sam.balances()).toEqual({ left: 20, carried: 10 });
});

test("August leave after a backdated June departure stays booked without costing days", async ({
  orm,
  seed,
  transact,
}) => {
  const sam = await samWithCarryOver(orm, seed, transact);
  const booking = await sam.book("2026-06-01", "2026-08-03", "2026-08-07");
  await sam.nightlyJob("2027-01-01");

  await sam.changeEndDate("2026-06-30");

  const rows = await whosOutService(orm, { today: "2027-01-05" }).readWhosOut(OWNER, {
    employeeIds: [sam.employeeId],
    from: "2026-08-03",
    until: "2026-08-07",
  });
  expect(rows.get(sam.employeeId)?.timeOff).toMatchObject([
    { id: booking.id, status: "approved", deductedDays: 0 },
  ]);
});

test("a backdated departure preserves carried days set by an admin", async ({
  orm,
  seed,
  transact,
}) => {
  const sam = await samWithCarryOver(orm, seed, transact);
  await sam.nightlyJob("2027-01-01");
  const { allowanceId } = await sam.card("2027-01-05");
  await carryOverService(orm, { today: "2027-01-05" }).setCarriedOverDays(OWNER, {
    allowanceId: allowanceId!,
    leaveYear: "current_leave_year",
    days: 3,
    useBy: null,
    comment: "Agreed with Sam",
  });

  await sam.changeEndDate("2026-06-30");

  expect(await sam.carriedDays()).toBe(3);
});

test("a departure this year leaves last year's ledger and the carried days untouched", async ({
  orm,
  seed,
  transact,
}) => {
  const sam = await samWithCarryOver(orm, seed, transact);
  await sam.nightlyJob("2027-01-01");
  const before = await sam.endedYear();
  const carried = await sam.carryOverLines("2027-01-01");

  await sam.changeEndDate("2027-06-30");

  expect(await sam.endedYear()).toEqual(before);
  expect(await sam.carryOverLines("2027-01-01")).toEqual(carried);
});

async function samWithCarryOver(orm: Orm, seed: TestSeed, transact: Transact) {
  const sam = await seedCarryOverEmployee(orm, seed, transact, { left: 20 });
  const endedYear = async () => (await readAllowances(orm, sam.employeeId))[0]!;
  const carriedDays = async () => (await sam.card("2027-01-05")).carriedOver;
  return {
    ...sam,
    endedYear,
    carriedDays,
    balances: async () => ({ left: (await endedYear()).total, carried: await carriedDays() }),
    changeEndDate: (endDate: string | null, today = "2027-01-05") =>
      employeeServices(orm, { transact: transactWithTimeOffEvents(orm, { today }) }).updateEmployee(
        OWNER,
        { id: sam.employeeId, endDate },
      ),
  };
}
