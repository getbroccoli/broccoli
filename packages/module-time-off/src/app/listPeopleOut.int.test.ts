import {
  bookTimeOffService,
  expect,
  leaveRequestSetup,
  OWNER,
  seedAnnualLeaveEmployee,
  signedIn,
  test,
  whosOutService,
} from "#test/support";

const FORTNIGHT = { from: "2026-12-07", until: "2026-12-20" };

test("lists only people with approved time off on a day of the range", async ({
  orm,
  seed,
  transact,
}) => {
  const { employeeId, timeOffTypeId } = await seedAnnualLeaveEmployee(orm, seed, transact);
  const before = await seed.employee({ startDate: "2025-01-01" });
  const cancelled = await seed.employee({ startDate: "2025-01-01" });
  const booking = bookTimeOffService(orm);
  const book = (person: string, startDate: string, endDate: string) =>
    booking.bookTimeOff(OWNER, { employeeId: person, timeOffTypeId, startDate, endDate });
  await book(employeeId, "2026-12-03", "2026-12-08");
  await book(before.id, "2026-12-03", "2026-12-04");
  const { id: timeOffId } = await book(cancelled.id, "2026-12-08", "2026-12-08");
  await booking.cancelTimeOff(OWNER, { timeOffId });

  const people = await whosOutService(orm).listPeopleOut(OWNER, FORTNIGHT);

  expect(people.map(({ id }) => id)).toEqual([employeeId]);
});

test("leaves out a person whose request awaits approval", async ({ orm, seed }) => {
  const { requests, requester, input } = await leaveRequestSetup(orm, seed);
  await requests.requestTimeOff(requester, input);

  expect(await whosOutService(orm).listPeopleOut(requester, FORTNIGHT)).toEqual([]);
});

test("leaves out people the caller may not read", async ({ orm, seed, transact }) => {
  const person = await seedAnnualLeaveEmployee(orm, seed, transact);
  const other = await seed.employee({ startDate: "2025-01-01" });
  const day = { startDate: "2026-12-07", endDate: "2026-12-07" };
  await bookTimeOffService(orm).bookTimeOff(OWNER, { ...person, ...day });
  await bookTimeOffService(orm).bookTimeOff(OWNER, { ...person, employeeId: other.id, ...day });
  const caller = signedIn(orm, {
    employeeId: other.id,
    grants: [{ key: "employee.read.self", object: "employee", actions: ["read"], scope: "self" }],
  });

  const people = await whosOutService(orm).listPeopleOut(caller, FORTNIGHT);

  expect(people.map(({ id }) => id)).toEqual([other.id]);
});
