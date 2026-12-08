import { exampleItems } from "../db";
import { expect, SYSTEM, test, testTransactor } from "#test/support";
import { exampleDemo } from "./exampleDemo";

test("fills items assigned to the given people", async ({ orm, seed }) => {
  const people = [
    await seed.employee({ firstName: "Sam" }),
    await seed.employee({ firstName: "Ben" }),
  ];
  const ids = people.map(({ id }) => id);

  await testTransactor(orm)((tx) => exampleDemo.fill(SYSTEM, tx, people));

  const items = await orm.select().from(exampleItems);
  expect(items).toHaveLength(4);
  expect(new Set(items.map(({ status }) => status))).toEqual(
    new Set(["planned", "active", "done"]),
  );
  for (const { assigneeId, coordinatorId } of items) {
    expect(ids).toContain(assigneeId);
    expect(ids).toContain(coordinatorId);
  }
});
