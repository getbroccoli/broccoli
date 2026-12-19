import type { Orm } from "@getbroccoli/sdk/db";
import { assetPages, expect, seedItem, signedIn, test, type TestSeed } from "#test/support";
import { itemRepository } from "../db";

const START = "acme.example.startItem";

test("a coordinator starts a planned item", async ({ orm, seed }) => {
  const { start, coordinator, row } = await startPage(orm, seed);

  await start(coordinator);

  expect(await row()).toMatchObject({ status: "active" });
});

test.for(["active", "done"] as const)(
  "refuses starting an item that is %s, as its page hides the button",
  async (status, { orm, seed }) => {
    const { start, coordinator, row } = await startPage(orm, seed, status);

    await expect(start(coordinator)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "This action isn't available for this record now.",
    });
    expect(await row()).toMatchObject({ status });
  },
);

test("refuses starting an item the caller cannot read, as one that does not exist", async ({
  orm,
  seed,
}) => {
  const { start, coordinator } = await startPage(orm, seed);
  const other = await seed.employee();
  const unshared = await seedItem(orm, { reference: "C-5", assigneeId: other.id, shared: "false" });
  const unknown = "00000000-0000-4000-8000-000000000001";
  const refusal = { code: "NOT_FOUND", message: "There is no such record." };

  await expect(start(coordinator, unshared)).rejects.toMatchObject(refusal);
  await expect(start(coordinator, unknown)).rejects.toMatchObject(refusal);
  expect((await itemRepository(orm).findByIds([unshared]))[0]).toMatchObject({ status: "planned" });
});

test("an employee who may not change the status cannot start their own planned item", async ({
  orm,
  seed,
}) => {
  const { start, employee, row } = await startPage(orm, seed);

  await expect(start(employee)).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await row()).toMatchObject({ status: "planned" });
});

async function startPage(
  orm: Orm,
  seed: TestSeed,
  status: "planned" | "active" | "done" = "planned",
) {
  const { service, grantsOf } = assetPages(orm, seed);
  const ben = await seed.employee({ firstName: "Ben", lastName: "Cole" });
  const sam = await seed.employee({ firstName: "Samuel", lastName: "Hart" });
  const itemId = await seedItem(orm, { reference: "C-4", assigneeId: sam.id, status });
  return {
    coordinator: signedIn(orm, {
      employeeId: ben.id,
      grants: grantsOf("acme.example.COORDINATOR"),
    }),
    employee: signedIn(orm, { employeeId: sam.id, grants: grantsOf("EMPLOYEE") }),
    start: (viewer: Parameters<typeof service.call>[0], id = itemId) =>
      service.call(viewer, { action: START, values: { itemId: id } }),
    row: async () => (await itemRepository(orm).findByIds([itemId]))[0],
  };
}
