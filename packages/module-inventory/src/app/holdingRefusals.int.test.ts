import { addDays, formatShortDay, parseCalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import { sql } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import { expect, handOut, laptopForSam, signedIn, test } from "#test/support";

const TODAY = todayInLondon();
const YESTERDAY = addDays(TODAY, -1);
const TOMORROW = addDays(TODAY, 1);
const shortDay = (day: string) => formatShortDay(parseCalendarDate(day)!);
/** A refusal the dialog shows under one field, in its own words. */
const refused = (field: string, message: string) => ({
  code: "INVALID_INPUT",
  message,
  fieldErrors: [{ field, code: "invalid", message }],
});

test("refuses both to someone who reads assets but can't change them", async ({ orm, seed }) => {
  const { call, manager, sam, laptop, readAsset, holdings } = await laptopForSam(orm, seed);
  const reader = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: [
      ...PERMISSION_PROFILES.EMPLOYEE.grants,
      { key: "t.asset", object: "inventory.asset", actions: ["read"], scope: "all" },
      { key: "t.holding", object: "inventory.holding", actions: ["read"], scope: "all" },
    ],
  });

  await expect(
    call(reader, "inventory.handOut", { assetId: laptop.id, holder: sam.id, conditionOut: "GOOD" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "You are not allowed to do this." });
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    conditionOut: "GOOD",
  });
  await expect(
    call(reader, "inventory.takeBack", { assetId: laptop.id, outcome: "LOST" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", message: "You are not allowed to do this." });
  expect(await readAsset()).toMatchObject({ status: "ASSIGNED", holder: sam.id });
  expect(await holdings()).toHaveLength(1);
});

test("refuses handing an asset to yourself or taking it back from yourself", async ({
  orm,
  seed,
}) => {
  const { call, as, addAsset, manager, laptop } = await laptopForSam(orm, seed);
  const managerId = manager.user!.employeeId!;

  await expect(
    call(manager, "inventory.handOut", {
      assetId: laptop.id,
      holder: managerId,
      conditionOut: "GOOD",
    }),
  ).rejects.toMatchObject(refused("holder", "You can't hand an asset to yourself."));

  const other = await as("inventory.MANAGER");
  const phone = await addAsset(other, { name: "Phone" });
  await call(other, "inventory.handOut", {
    assetId: phone.id,
    holder: managerId,
    conditionOut: "GOOD",
  });
  await expect(
    call(manager, "inventory.takeBack", { assetId: phone.id, outcome: "LOST" }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "You can't take an asset back from yourself.",
  });
});

test("refuses both for your own asset while acting as an inventory manager", async ({
  orm,
  seed,
}) => {
  const { call, asAdmin, actingAsManager, manager, laptop } = await laptopForSam(orm, seed);
  const admin = await asAdmin();
  const acting = await actingAsManager(admin);
  const handToAdmin = {
    assetId: laptop.id,
    holder: admin.user!.employeeId!,
    conditionOut: "GOOD",
  };

  await expect(call(acting, "inventory.handOut", handToAdmin)).rejects.toMatchObject(
    refused("holder", "You can't hand an asset to yourself."),
  );

  await call(manager, "inventory.handOut", handToAdmin);
  await expect(
    call(acting, "inventory.takeBack", { assetId: laptop.id, outcome: "LOST" }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "You can't take an asset back from yourself.",
  });
});

test("hands out only an asset in stock, and takes back only an assigned one", async ({
  orm,
  seed,
}) => {
  const { call, addAsset, manager, sam, laptop } = await laptopForSam(orm, seed);
  const inRepair = await addAsset(manager, { name: "Printer" });
  const lost = await addAsset(manager, { name: "Phone" });
  const inStock = await addAsset(manager, { name: "Monitor" });
  await call(manager, "inventory.setAssetStatus", { assetId: inRepair.id, status: "IN_REPAIR" });
  await call(manager, "inventory.setAssetStatus", { assetId: lost.id, status: "LOST" });
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    conditionOut: "GOOD",
  });
  const notNow = { code: "CONFLICT", message: "This action isn't available for this record now." };

  for (const asset of [laptop, inRepair, lost]) {
    await expect(
      call(manager, "inventory.handOut", {
        assetId: asset.id,
        holder: sam.id,
        conditionOut: "GOOD",
      }),
    ).rejects.toMatchObject(notNow);
  }
  for (const asset of [inStock, inRepair, lost]) {
    await expect(
      call(manager, "inventory.takeBack", { assetId: asset.id, outcome: "LOST" }),
    ).rejects.toMatchObject(notNow);
  }
});

test("refuses a hand out once the asset left stock while the dialog was open", async ({
  orm,
  seed,
}) => {
  const { module, transact, call, manager, sam, laptop, readAsset } = await laptopForSam(orm, seed);
  await call(manager, "inventory.setAssetStatus", { assetId: laptop.id, status: "LOST" });
  const params = { assetId: laptop.id, holder: sam.id, conditionOut: "GOOD" as const };

  // Straight to the action, as a call that passed the page's check before the status changed.
  await expect(
    transact((tx) => module.pageActions["inventory.handOut"].run(manager, tx, params)),
  ).rejects.toMatchObject({ code: "CONFLICT", message: "This asset isn't in stock." });
  expect(await readAsset()).toMatchObject({ status: "LOST" });
});

test("refuses days after today, and a take back before the hand out", async ({ orm, seed }) => {
  const { call, manager, sam, london, laptop, holdings } = await laptopForSam(orm, seed);
  const later = (field: string) => refused(field, "Pick today or an earlier day.");

  await expect(
    call(manager, "inventory.handOut", {
      assetId: laptop.id,
      holder: sam.id,
      from: TOMORROW,
      conditionOut: "GOOD",
    }),
  ).rejects.toMatchObject(later("from"));
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    from: YESTERDAY,
    returnBy: addDays(TODAY, 30),
    conditionOut: "GOOD",
  });
  await expect(
    call(manager, "inventory.takeBack", { assetId: laptop.id, until: TOMORROW, outcome: "LOST" }),
  ).rejects.toMatchObject(later("until"));
  await expect(
    call(manager, "inventory.takeBack", {
      assetId: laptop.id,
      until: addDays(TODAY, -2),
      outcome: "LOST",
    }),
  ).rejects.toMatchObject(refused("until", `Until can't be before ${shortDay(YESTERDAY)}.`));
  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    until: YESTERDAY,
    outcome: "RETURNED",
    conditionIn: "GOOD",
    location: london.id,
  });
  expect(await holdings()).toEqual([
    expect.objectContaining({ from: YESTERDAY, until: YESTERDAY }),
  ]);
});

test("refuses a return day before the hand out", async ({ orm, seed }) => {
  const { call, manager, sam, laptop, readAsset } = await laptopForSam(orm, seed);

  await expect(
    call(manager, "inventory.handOut", {
      assetId: laptop.id,
      holder: sam.id,
      returnBy: YESTERDAY,
      conditionOut: "GOOD",
    }),
  ).rejects.toMatchObject(refused("returnBy", `Return by can't be before ${shortDay(TODAY)}.`));
  expect(await readAsset()).toMatchObject({ status: "IN_STOCK" });
});

test("hands out again from the day the last holder gave it back, never before", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, london, laptop } = await laptopForSam(orm, seed);
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    from: addDays(TODAY, -10),
    conditionOut: "GOOD",
  });
  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    until: addDays(TODAY, -5),
    outcome: "RETURNED",
    conditionIn: "GOOD",
    location: london.id,
  });

  await expect(
    call(manager, "inventory.handOut", {
      assetId: laptop.id,
      holder: sam.id,
      from: addDays(TODAY, -6),
      conditionOut: "GOOD",
    }),
  ).rejects.toMatchObject(
    refused(
      "from",
      `From can't be before ${shortDay(addDays(TODAY, -5))}, when the last holder gave it back.`,
    ),
  );
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    from: addDays(TODAY, -5),
    conditionOut: "GOOD",
  });
});

test("asks for the condition when handing out, and the place too when taking back", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, laptop, readAsset } = await laptopForSam(orm, seed);
  await expect(
    call(manager, "inventory.handOut", { assetId: laptop.id, holder: sam.id }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT", fieldErrors: [{ field: "conditionOut" }] });
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    conditionOut: "GOOD",
  });

  await expect(
    call(manager, "inventory.takeBack", { assetId: laptop.id, outcome: "RETURNED" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "conditionIn" }, { field: "location" }],
  });
  expect(await readAsset()).toMatchObject({ status: "ASSIGNED" });
  await expect(
    call(manager, "inventory.takeBack", {
      assetId: laptop.id,
      outcome: "RETURNED",
      conditionIn: "GOOD",
      location: crypto.randomUUID(),
    }),
  ).rejects.toMatchObject(refused("location", "Choose a location from the list."));
  expect(await readAsset()).toMatchObject({ status: "ASSIGNED" });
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
  ).rejects.toMatchObject(refused("location", "Choose a location from the list."));
  expect(await readAsset()).toMatchObject({ status: "ASSIGNED" });
});

test("refuses a holder who doesn't exist and writes nothing", async ({ orm, seed }) => {
  const { call, manager, laptop, readAsset, holdings, flow } = await laptopForSam(orm, seed);

  await expect(
    call(manager, "inventory.handOut", {
      assetId: laptop.id,
      holder: "00000000-0000-4000-8000-000000000001",
      conditionOut: "GOOD",
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND", message: "There is no such person." });
  expect(await readAsset()).toMatchObject({ status: "IN_STOCK", holder: null });
  expect(await holdings()).toEqual([]);
  expect(flow.queuedJobs).toEqual([]);
});

test("hands an asset to someone who hasn't joined, without an email", async ({ orm, seed }) => {
  const { call, manager, laptop, readAsset, flow } = await laptopForSam(orm, seed);
  const newcomer = await seed.employee({ firstName: "Nia", lastName: "Shaw" });

  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: newcomer.id,
    conditionOut: "GOOD",
  });

  expect(await readAsset()).toMatchObject({ status: "ASSIGNED", holder: newcomer.id });
  expect(flow.queuedJobs).toEqual([]);
});

test("the database keeps one open holding per asset, and an assigned asset nowhere", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, london, laptop } = await laptopForSam(orm, seed);
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    conditionOut: "GOOD",
  });

  await expect(handOut(orm, laptop.id, sam.id)).rejects.toMatchObject({
    cause: { constraint: "inventory_holdings_one_open_idx" },
  });
  await expect(
    orm.execute(
      sql`update inventory_assets set location_id = ${london.id} where id = ${laptop.id}`,
    ),
  ).rejects.toMatchObject({ cause: { constraint: "inventory_assets_assigned_nowhere_check" } });
});
