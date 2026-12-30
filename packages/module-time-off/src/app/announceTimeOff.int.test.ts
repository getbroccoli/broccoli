import { expect, leaveRequestSetup, OWNER, pendingRequest, test } from "#test/support";

test("tells everyone who reads the person once their request is approved", async ({
  orm,
  seed,
}) => {
  const { tasks, manager, task, input, published } = await pendingRequest(orm, seed);
  expect(peopleChanged(published)).toEqual([]);

  await tasks.markDone(manager, task.id, { result: { code: "approved" } });

  expect(peopleChanged(published)).toEqual([input.employeeId]);
});

test("tells everyone who reads the person about booked and cancelled time off", async ({
  orm,
  seed,
}) => {
  const { bookings, input, published } = await leaveRequestSetup(orm, seed);

  const { id: timeOffId } = await bookings.bookTimeOff(OWNER, input);
  expect(peopleChanged(published)).toEqual([input.employeeId]);

  await bookings.cancelTimeOff(OWNER, { timeOffId });
  expect(peopleChanged(published)).toEqual([input.employeeId, input.employeeId]);
});

/** The people the published record changes name, in order. */
function peopleChanged(published: Awaited<ReturnType<typeof leaveRequestSetup>>["published"]) {
  return published.flatMap((event) =>
    event.type === "records.changed" && event.payload.recordType === "employee"
      ? [event.payload.recordId]
      : [],
  );
}
