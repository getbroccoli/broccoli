import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import type { TestSeed } from "@getbroccoli/api/testing";

import { expect, handOut, joinedEmployee, laptopForSam, signedIn, test } from "#test/support";

const ASSET = "inventory.Asset";
const GOOD = { conditionOut: "GOOD" };

/** The laptop kit with a second asset in stock, a third Mia holds and a fourth that is retired. */
async function fourAssets(orm: Orm, seed: TestSeed) {
  const kit = await laptopForSam(orm, seed);
  const mia = await joinedEmployee(seed, "Mia", "Jones");
  const [phone, held, retired] = [
    await kit.addAsset(kit.manager, { name: "Phone" }),
    await kit.addAsset(kit.manager, { name: "Monitor" }),
    await kit.addAsset(kit.manager, { name: "Chair" }),
  ];
  await handOut(orm, held.id, mia.id);
  await kit.call(kit.manager, "inventory.setAssetStatus", {
    assetId: retired.id,
    status: "RETIRED",
  });
  const assetIds = [kit.laptop.id, phone.id, held.id, retired.id];
  /** The assets' values, in the order of `assetIds`. */
  const readAssets = async () => {
    const rows = await kit.ports.readRecordsByIds(kit.manager, ASSET, assetIds);
    return assetIds.map((id) => rows.find((row) => row.id === id)!.values);
  };
  return { ...kit, mia, phone, held, retired, assetIds, readAssets };
}

test("hands out the assets in stock and says why it leaves out the others", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, mia, assetIds, readAssets, history } = await fourAssets(orm, seed);

  const result = await call(manager, "inventory.handOutAssets", {
    assetIds,
    holder: sam.id,
    returnBy: "2099-01-31",
    conditionOut: "WORN",
  });

  expect(result).toEqual({
    changed: 2,
    leftOut: 2,
    message: "2 assets handed out. 2 left out: 1 assigned, 1 retired.",
  });
  const toSam = { status: "ASSIGNED", holder: sam.id, returnBy: "2099-01-31", condition: "WORN" };
  expect(await readAssets()).toMatchObject([
    toSam,
    toSam,
    { status: "ASSIGNED", holder: mia.id },
    { status: "RETIRED", holder: null },
  ]);
  expect((await history())[0]).toMatchObject({ reason: "Handed out to Sam Carter" });
});

test("a manager hands assets to themselves without a condition, and the history names them", async ({
  orm,
  seed,
}) => {
  const { call, as, sam, laptop, phone, readAssets, history } = await fourAssets(orm, seed);
  const samManager = await as("inventory.MANAGER", sam.id);

  await call(samManager, "inventory.handOutAssets", {
    assetIds: [laptop.id, phone.id],
    holder: sam.id,
  });

  expect((await readAssets()).slice(0, 2)).toMatchObject([
    { holder: sam.id, condition: "GOOD" },
    { holder: sam.id, condition: null },
  ]);
  expect((await history())[0]).toMatchObject({
    author: { kind: "SIGNED_IN_USER", id: samManager.user?.userId },
    reason: "Handed out to Sam Carter",
  });
});

test("sends one email about everything handed to a person at once", async ({ orm, seed }) => {
  const { call, manager, sam, laptop, phone, delivered } = await fourAssets(orm, seed);

  await call(manager, "inventory.handOutAssets", {
    assetIds: [laptop.id, phone.id],
    holder: sam.id,
    returnBy: "2099-01-31",
    ...GOOD,
  });

  const mail = await delivered();
  expect(mail).toMatchObject([{ to: "sam@example.com", subject: "2 assets were handed to you" }]);
  expect(mail[0]?.blocks).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ text: `Laptop · ${laptop.tag}` }),
      expect.objectContaining({ text: `Phone · ${phone.tag}` }),
      expect.objectContaining({ text: "Return them by 31 Jan 2099." }),
      expect.objectContaining({ label: "Open my assets" }),
    ]),
  );
});

test("takes back what several people hold and sends each one email", async ({ orm, seed }) => {
  const { call, manager, sam, london, laptop, phone, held, assetIds, readAssets, delivered } =
    await fourAssets(orm, seed);
  await handOut(orm, laptop.id, sam.id);
  await handOut(orm, phone.id, sam.id);

  const result = await call(manager, "inventory.takeBackAssets", {
    assetIds,
    conditionIn: "WORN",
    location: london.id,
  });

  expect(result).toMatchObject({
    changed: 3,
    message: "3 assets taken back. 1 left out: 1 retired.",
  });
  const back = { status: "IN_STOCK", holder: null, condition: "WORN", location: london.id };
  expect(await readAssets()).toMatchObject([back, back, back, { status: "RETIRED" }]);
  const mail = await delivered();
  expect(mail.map(({ to, subject }) => ({ to, subject }))).toEqual(
    expect.arrayContaining([
      { to: "sam@example.com", subject: "2 assets were taken back" },
      { to: "mia@example.com", subject: `Monitor · ${held.tag} was taken back` },
    ]),
  );
  expect(mail).toHaveLength(2);
});

test("takes back what the manager holds themselves, without a condition", async ({ orm, seed }) => {
  const { call, as, held, mia } = await fourAssets(orm, seed);
  const miaManager = await as("inventory.MANAGER", mia.id);

  const result = await call(miaManager, "inventory.takeBackAssets", { assetIds: [held.id] });

  expect(result).toMatchObject({ changed: 1 });
});

test("moves the assets nobody holds, with a history line each", async ({ orm, seed }) => {
  const { call, manager, london, phone, assetIds, readAssets, history } = await fourAssets(
    orm,
    seed,
  );
  await call(manager, "inventory.setAssetLocation", { assetId: phone.id, location: london.id });

  const result = await call(manager, "inventory.setAssetsLocation", {
    assetIds,
    location: london.id,
  });

  expect(result).toMatchObject({
    changed: 2,
    message: "2 assets moved. 2 left out: 1 already there, 1 assigned.",
  });
  expect((await readAssets()).map(({ location }) => location)).toEqual([
    london.id,
    london.id,
    null,
    london.id,
  ]);
  expect((await history())[0]).toMatchObject({
    changes: [{ field: "location", newLabel: "London office" }],
  });
});

test("changes nothing when From is before one of the assets came back", async ({ orm, seed }) => {
  const { call, manager, sam, phone, assetIds, readAssets } = await fourAssets(orm, seed);
  await handOut(orm, phone.id, sam.id);
  await call(manager, "inventory.takeBack", {
    assetId: phone.id,
    outcome: "RETURNED",
    conditionIn: "GOOD",
  });

  const early = call(manager, "inventory.handOutAssets", {
    assetIds,
    holder: sam.id,
    from: "2020-01-01",
    ...GOOD,
  });

  await expect(early).rejects.toThrow(`the last holder gave ${phone.tag} back`);
  expect((await readAssets())[0]).toMatchObject({ status: "IN_STOCK" });
});

test("leaves out a reserved asset, and reserves none together", async ({ orm, seed }) => {
  const { call, manager, sam, mia, laptop, phone, readAssets } = await fourAssets(orm, seed);
  const later = { holder: sam.id, from: "2099-01-01", ...GOOD };
  await call(manager, "inventory.handOut", { assetId: laptop.id, ...later });

  const today = await call(manager, "inventory.handOutAssets", {
    assetIds: [laptop.id],
    holder: mia.id,
    ...GOOD,
  });
  const together = call(manager, "inventory.handOutAssets", { assetIds: [phone.id], ...later });

  expect(today).toMatchObject({ message: "Nothing was handed out. 1 left out: 1 reserved." });
  await expect(together).rejects.toMatchObject({ fieldErrors: [{ field: "from" }] });
  expect(await readAssets()).toMatchObject([
    { status: "RESERVED" },
    { status: "IN_STOCK" },
    {},
    {},
  ]);
});

test("moves a reserved asset and keeps its reservation, but takes none back", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, london, laptop, readAssets } = await fourAssets(orm, seed);
  const assetIds = [laptop.id];
  await call(manager, "inventory.handOut", {
    assetId: laptop.id,
    holder: sam.id,
    from: "2099-01-01",
    ...GOOD,
  });

  const back = await call(manager, "inventory.takeBackAssets", { assetIds, conditionIn: "WORN" });
  const moved = await call(manager, "inventory.setAssetsLocation", {
    assetIds,
    location: london.id,
  });

  expect(back).toMatchObject({ message: "Nothing was taken back. 1 left out: 1 reserved." });
  expect(moved).toMatchObject({ changed: 1, message: "1 asset moved." });
  expect((await readAssets())[0]).toMatchObject({
    status: "RESERVED",
    reservedFor: sam.id,
    reservedFrom: "2099-01-01",
    condition: "GOOD",
    location: london.id,
  });
});

test("changes nothing when the location is gone", async ({ orm, seed }) => {
  const { call, manager, assetIds } = await fourAssets(orm, seed);

  const gone = call(manager, "inventory.setAssetsLocation", {
    assetIds,
    location: "00000000-0000-4000-8000-000000000099",
  });

  await expect(gone).rejects.toMatchObject({ fieldErrors: [{ field: "location" }] });
});

test("a team's manager changes only what their reports hold", async ({ orm, seed }) => {
  const { call, module, sam, laptop, assetIds, readAssets } = await fourAssets(orm, seed);
  await handOut(orm, laptop.id, sam.id);
  const lead = await seed.employee();
  await seed.manager(sam.id, lead.id);
  const teamManager = signedIn(orm, {
    employeeId: lead.id,
    grants: [
      ...PERMISSION_PROFILES.EMPLOYEE.grants,
      ...module.permissions.grants!.EMPLOYEE!,
      {
        key: "t.team",
        object: "inventory.asset",
        actions: ["update"],
        scope: "all_reports",
        fields: "*",
      },
    ],
  });

  const result = await call(teamManager, "inventory.takeBackAssets", {
    assetIds,
    conditionIn: "GOOD",
  });

  expect(result).toMatchObject({
    changed: 1,
    message: "1 asset taken back. 3 left out: 3 not yours to manage.",
  });
  expect((await readAssets()).map(({ status }) => status)).toEqual([
    "IN_STOCK",
    "IN_STOCK",
    "ASSIGNED",
    "RETIRED",
  ]);
});

test("moves nothing for someone who may only change notes", async ({ orm, seed }) => {
  const { call, module, london, laptop, phone, readAssets } = await fourAssets(orm, seed);
  const before = await readAssets();
  const noteTaker = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: [
      ...PERMISSION_PROFILES.EMPLOYEE.grants,
      ...module.permissions.grants!.EMPLOYEE!,
      {
        key: "t.notes",
        object: "inventory.asset",
        actions: ["read", "update"],
        scope: "all",
        fields: ["notes"],
      },
    ],
  });

  const result = await call(noteTaker, "inventory.setAssetsLocation", {
    assetIds: [laptop.id, phone.id],
    location: london.id,
  });

  expect(result).toMatchObject({
    changed: 0,
    message: "Nothing was moved. 2 left out: 2 not yours to manage.",
  });
  expect(await readAssets()).toEqual(before);
});

test("refuses an employee every bulk change", async ({ orm, seed }) => {
  const { call, as, sam, assetIds } = await fourAssets(orm, seed);
  const employee = await as("EMPLOYEE");
  const forbidden = { code: "FORBIDDEN" };

  await expect(
    call(employee, "inventory.handOutAssets", { assetIds, holder: sam.id, ...GOOD }),
  ).rejects.toMatchObject(forbidden);
  await expect(
    call(employee, "inventory.takeBackAssets", { assetIds, conditionIn: "GOOD" }),
  ).rejects.toMatchObject(forbidden);
  await expect(
    call(employee, "inventory.setAssetsLocation", { assetIds, location: null }),
  ).rejects.toMatchObject(forbidden);
});

test("refuses more than 100 assets", async ({ orm, seed }) => {
  const { call, manager } = await laptopForSam(orm, seed);
  const assetIds = Array.from(
    { length: 101 },
    (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  );

  await expect(
    call(manager, "inventory.setAssetsLocation", { assetIds, location: null }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});
