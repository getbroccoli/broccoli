import { queryCounter } from "@getbroccoli/sdk/testing";
import type { Tasks } from "@getbroccoli/sdk/tasks";

import { expect, signedIn, taskService, test } from "#test/support";

test("listing my open tasks uses the same query count for one record and a hundred", async ({
  orm,
  seed,
}) => {
  const assignee = await seed.employee();
  const ids = (await seed.employees(100)).map(({ id }) => id);
  const assigned = await Promise.all(
    ids.map((recordId) =>
      seed.task({
        assigneeEmployeeId: assignee.id,
        record: { recordType: "employee", recordId },
      }),
    ),
  );
  const counter = queryCounter(orm);
  const tasks: Tasks = taskService(counter.orm);
  const list = (recordIds: string[]) => {
    const ctx = signedIn(counter.orm, { employeeId: assignee.id, profiles: ["EMPLOYEE"] });
    return counter.count(() => tasks.listMyOpenTasksOnRecords(ctx, "employee", recordIds));
  };

  const one = await list(ids.slice(0, 1));
  const hundred = await list(ids);

  expect(one.queries).toBeGreaterThan(0);
  expect(hundred.queries).toBe(one.queries);
  expect(one.result).toEqual(new Map([[ids[0], [assigned[0]]]]));
  expect(hundred.result).toEqual(new Map(ids.map((id, i) => [id, [assigned[i]]])));
});
