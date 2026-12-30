import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";
import type { TestSeed } from "@getbroccoli/api/testing";

import {
  createRecordHistoryReaderService,
  expect,
  handOut,
  laptopForSam,
  signedIn,
  test,
} from "#test/support";

const ASSET = "inventory.Asset";
const FORBIDDEN = { code: "FORBIDDEN" };
const RETURNED = { outcome: "RETURNED", conditionIn: "WORN" };

/** The laptop kit with Mia, who reads every asset but may change only her reports': Sam is one. */
async function teamOfMia(orm: Orm, seed: TestSeed) {
  const kit = await laptopForSam(orm, seed);
  const mia = await seed.employee({ firstName: "Mia", lastName: "Jones" });
  await seed.manager(kit.sam.id, mia.id);
  const teamManager = signedIn(orm, {
    employeeId: mia.id,
    grants: [
      ...PERMISSION_PROFILES.EMPLOYEE.grants,
      ...kit.module.permissions.grants!.EMPLOYEE!,
      { key: "t.asset", object: "inventory.asset", actions: ["read"], scope: "all" },
      {
        key: "t.team",
        object: "inventory.asset",
        actions: ["update"],
        scope: "all_reports",
        fields: "*",
      },
    ],
  });
  const stranger = await seed.employee({ firstName: "Omar", lastName: "Khan" });
  /** Whether the asset page shows Mia the laptop's buttons. */
  const mayUpdate = async () => {
    const reader = createRecordHistoryReaderService(orm, kit.registry);
    return (await reader.readAccess(teamManager, ASSET, [kit.laptop.id])).get(kit.laptop.id)!
      .canUpdate;
  };
  return { ...kit, teamManager, mia, stranger, mayUpdate };
}

test("a team's manager takes back an asset a report holds", async ({ orm, seed }) => {
  const { call, mayUpdate, teamManager, sam, laptop, readAsset, holdings } = await teamOfMia(
    orm,
    seed,
  );
  await handOut(orm, laptop.id, sam.id);
  expect(await mayUpdate()).toBe(true);

  const result = await call(teamManager, "inventory.takeBack", {
    assetId: laptop.id,
    ...RETURNED,
  });

  // The asset left the manager's reach, so the list they land on says it worked.
  expect(result).toEqual({ message: "Asset taken back." });
  expect(await readAsset()).toMatchObject({ status: "IN_STOCK", holder: null, condition: "WORN" });
  expect(await holdings()).toMatchObject([{ holder: sam.id, outcome: "RETURNED" }]);
});

test("a team's manager marks an asset a report holds lost", async ({ orm, seed }) => {
  const { call, teamManager, sam, laptop, readAsset } = await teamOfMia(orm, seed);
  await handOut(orm, laptop.id, sam.id);

  const result = await call(teamManager, "inventory.takeBack", {
    assetId: laptop.id,
    outcome: "LOST",
  });

  expect(result).toEqual({ message: "Asset marked lost." });
  expect(await readAsset()).toMatchObject({ status: "LOST", holder: null });
});

test("refuses a team's manager an asset someone outside the team holds", async ({ orm, seed }) => {
  const { call, mayUpdate, teamManager, stranger, laptop, readAsset } = await teamOfMia(orm, seed);
  await handOut(orm, laptop.id, stranger.id);

  await expect(
    call(teamManager, "inventory.takeBack", { assetId: laptop.id, ...RETURNED }),
  ).rejects.toMatchObject(FORBIDDEN);
  await expect(
    call(teamManager, "inventory.takeBack", { assetId: laptop.id, outcome: "LOST" }),
  ).rejects.toMatchObject(FORBIDDEN);

  expect(await readAsset()).toMatchObject({ status: "ASSIGNED", holder: stranger.id });
  expect(await mayUpdate()).toBe(false);
});

test("refuses a team's manager an asset in stock, even for a report", async ({ orm, seed }) => {
  const { call, teamManager, sam, laptop, readAsset } = await teamOfMia(orm, seed);

  await expect(
    call(teamManager, "inventory.handOut", {
      assetId: laptop.id,
      holder: sam.id,
      conditionOut: "GOOD",
    }),
  ).rejects.toMatchObject(FORBIDDEN);
  await expect(
    call(teamManager, "inventory.setAssetStatus", { assetId: laptop.id, status: "RETIRED" }),
  ).rejects.toMatchObject(FORBIDDEN);

  expect(await readAsset()).toMatchObject({ status: "IN_STOCK", holder: null });
});

test("refuses a team's manager the asset they hold themselves", async ({ orm, seed }) => {
  const { call, teamManager, mia, laptop, readAsset } = await teamOfMia(orm, seed);
  await handOut(orm, laptop.id, mia.id);

  await expect(
    call(teamManager, "inventory.takeBack", { assetId: laptop.id, ...RETURNED }),
  ).rejects.toMatchObject(FORBIDDEN);

  expect(await readAsset()).toMatchObject({ status: "ASSIGNED", holder: mia.id });
});

test("refuses a team's manager a report's tag", async ({ orm, seed }) => {
  const { call, teamManager, sam, laptop, readAsset } = await teamOfMia(orm, seed);
  await handOut(orm, laptop.id, sam.id);

  await expect(
    call(teamManager, "inventory.setAssetTag", { assetId: laptop.id, tag: "MINE-1" }),
  ).rejects.toMatchObject({
    ...FORBIDDEN,
    message: "Only someone who manages every asset can change a tag.",
  });

  expect((await readAsset()).tag).toBe(laptop.tag);
});

test("refuses a manager who only reads the team's assets", async ({ orm, seed }) => {
  const { call, as, teamManager, sam, laptop, readAsset } = await teamOfMia(orm, seed);
  await handOut(orm, laptop.id, sam.id);
  const reader = await as("EMPLOYEE", teamManager.user!.employeeId!);

  await expect(
    call(reader, "inventory.takeBack", { assetId: laptop.id, ...RETURNED }),
  ).rejects.toMatchObject(FORBIDDEN);

  expect(await readAsset()).toMatchObject({ status: "ASSIGNED", holder: sam.id });
});
