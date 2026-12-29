import { sql } from "@getbroccoli/sdk/db";

import { expect, handOut, laptopForSam, test } from "#test/support";

test("takes back an asset whose holder was removed, and emails nobody", async ({ orm, seed }) => {
  const { call, manager, sam, london, laptop, readAsset, history, flow } = await laptopForSam(
    orm,
    seed,
  );
  const newcomer = await seed.employee({ firstName: "Nia", lastName: "Shaw" });
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: newcomer.id,
    conditionOut: "GOOD",
  });
  await orm.execute(sql`delete from employees where id = ${newcomer.id}`);

  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    outcome: "RETURNED",
    conditionIn: "WORN",
    location: london.id,
  });

  expect(await readAsset()).toMatchObject({
    status: "IN_STOCK",
    holderSince: null,
    condition: "WORN",
    location: london.id,
  });
  expect((await history())[0]).toMatchObject({
    reason: "Taken back from a removed person, worn, kept at London office",
  });
  expect(flow.queuedJobs).toEqual([]);
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    conditionOut: "WORN",
  });
});

test("asks for a known place when the holder was removed", async ({ orm, seed }) => {
  const { call, manager, laptop, readAsset } = await laptopForSam(orm, seed);
  const holder = await seed.employee();
  await handOut(orm, laptop.id, holder.id);
  await orm.execute(sql`delete from employees where id = ${holder.id}`);

  await expect(
    call(manager, "inventory.takeBack", {
      assetId: laptop.id,
      outcome: "RETURNED",
      conditionIn: "GOOD",
      location: crypto.randomUUID(),
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "location", message: "Choose a location from the list." }],
  });
  expect(await readAsset()).toMatchObject({ status: "ASSIGNED" });
});
