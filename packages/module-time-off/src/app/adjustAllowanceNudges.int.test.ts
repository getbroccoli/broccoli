import {
  allowanceService,
  expect,
  OWNER,
  recordChangedEvents,
  seedAnnualLeaveAllowance,
  test,
} from "#test/support";

test("tells open tabs the person's time off changed, once per new adjustment", async ({
  orm,
  seed,
  transact,
}) => {
  const { employeeId, allowanceId } = await seedAnnualLeaveAllowance(orm, seed, transact);
  const { transact: recording, events } = recordChangedEvents(orm);
  const service = allowanceService(orm, { transact: recording });
  const input = {
    allowanceId,
    amount: 2,
    comment: "Carry-over",
    requestId: "00000000-0000-4000-8000-000000000002",
  };

  await service.adjustAllowance(OWNER, input);

  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    recordType: "employee",
    recordId: employeeId,
    operation: "UPDATED",
    fields: ["timeOffTypes"],
    causeKind: "EDITED_DIRECTLY",
    causeRef: null,
  });
  expect(typeof events[0]!.historyId).toBe("string");
  // A retry that appends nothing tells nobody again.
  events.length = 0;
  await service.adjustAllowance(OWNER, input);
  expect(events).toEqual([]);
});
