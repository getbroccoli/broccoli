import {
  eventProcess,
  processService,
  seedProcess,
  transactWithProcesses,
} from "@getbroccoli/api/testing";
import { queryCounter } from "@getbroccoli/sdk/testing";
import { ADMIN, calendarDate, exampleProcessFields, expect, test } from "#test/support";

test("uses the same number of queries to start one or a hundred employee runs without custom fields", async ({
  orm,
  seed,
}) => {
  const counter = queryCounter(orm);
  const { recordTypes } = await exampleProcessFields(counter.orm);
  const employees = await seed.employees(101);
  const { key } = await seedProcess(orm, {
    key: "follow_up",
    definition: eventProcess("employees.added"),
  });
  const transact = transactWithProcesses(counter.orm, { today, recordTypes });
  const start = (ids: string[]) =>
    transact((tx) => {
      tx.publish("employees.added", { employeeIds: ids });
      return Promise.resolve();
    });

  const one = await counter.count(() => start([employees[0]!.id]));
  const hundred = await counter.count(() => start(employees.slice(1).map(({ id }) => id)));

  expect(one.queries).toBeGreaterThan(0);
  expect(hundred.queries).toBe(one.queries);
  expect(await processService(orm, { recordTypes }).listRuns(ADMIN, key)).toHaveLength(101);
});

const today = () => calendarDate("2026-12-03");
