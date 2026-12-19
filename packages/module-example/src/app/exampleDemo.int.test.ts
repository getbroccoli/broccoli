import { todayInUtc } from "@getbroccoli/sdk/dates";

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
  expect(items).toHaveLength(6);
  expect(new Set(items.map(({ status }) => status))).toEqual(
    new Set(["planned", "active", "done"]),
  );
  for (const { assigneeId, coordinatorId } of items) {
    expect(ids).toContain(assigneeId);
    expect(ids).toContain(coordinatorId);
  }
});

test("keeps a past date and a future date beside today's items", async ({ orm, seed }) => {
  const people = [await seed.employee({ firstName: "Sam" })];

  await testTransactor(orm)((tx) => exampleDemo.fill(SYSTEM, tx, people));

  const items = await orm.select().from(exampleItems);
  const dateOf = (reference: string) => items.find((item) => item.reference === reference)?.date;

  expect(dateOf("ISS-5")).toBe("2020-01-15");
  expect(dateOf("ISS-6")).toBe("2099-06-01");
  expect(dateOf("ISS-1")).toBe(todayInUtc());
});
