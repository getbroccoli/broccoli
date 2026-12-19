import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  expect,
  handOut,
  laptopForSam,
  seedEmploymentEnd,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";
import { ASSET_FIELDS } from "./assetFields";
import { HOLDER_LEAVING } from "./inventoryPage";

const SAM_LEAVES = "2099-01-29";

/** Sam holds a laptop and a phone, Joe a desk, and a chair is in stock. */
async function samsKit(orm: Orm, seed: TestSeed) {
  const kit = await laptopForSam(orm, seed);
  const joe = await seed.employee({ firstName: "Joe" });
  const phone = await kit.addAsset(kit.manager, { name: "Phone" });
  const desk = await kit.addAsset(kit.manager, { name: "Desk" });
  await kit.addAsset(kit.manager, { name: "Chair" });
  await handOut(orm, kit.laptop.id, kit.sam.id);
  await handOut(orm, phone.id, kit.sam.id);
  await handOut(orm, desk.id, joe.id);
  /** The Holder leaving view as `ctx` sees it: each asset's id and leaving day, and the footer's total. */
  const holderLeaving = async (ctx: SecurityContext = kit.manager, after?: string | null) => {
    const page = await kit.ports.listRecords(ctx, "inventory.Asset", {
      filter: HOLDER_LEAVING,
      order: { field: "leavingOn", direction: "ASC" },
      ...(after !== undefined && { first: 1, after }),
    });
    return {
      rows: page.edges.map(({ node }) => [node.id, node.values.leavingOn]),
      total: await page.totalCount(),
      endCursor: page.pageInfo.endCursor,
    };
  };
  return { ...kit, joe, phone, desk, holderLeaving };
}

test("giving Sam an end date puts his two assets in Holder leaving with that day", async ({
  orm,
  seed,
}) => {
  const { sam, laptop, phone, holderLeaving } = await samsKit(orm, seed);
  expect(await holderLeaving()).toMatchObject({ rows: [], total: 0 });

  await seedEmploymentEnd(orm, sam.id, SAM_LEAVES);

  const { rows, total } = await holderLeaving();
  expect(rows).toEqual(
    expect.arrayContaining([
      [laptop.id, SAM_LEAVES],
      [phone.id, SAM_LEAVES],
    ]),
  );
  expect(rows).toHaveLength(2);
  expect(total).toBe(2);
});

test("taking one asset back and marking the other lost empties Holder leaving", async ({
  orm,
  seed,
}) => {
  const { call, manager, sam, london, laptop, phone, holderLeaving } = await samsKit(orm, seed);
  await seedEmploymentEnd(orm, sam.id, SAM_LEAVES);

  await call(manager, "inventory.takeBack", {
    assetId: laptop.id,
    outcome: "RETURNED",
    conditionIn: "WORN",
    location: london.id,
  });
  expect(await holderLeaving()).toMatchObject({ rows: [[phone.id, SAM_LEAVES]], total: 1 });

  await call(manager, "inventory.takeBack", { assetId: phone.id, outcome: "LOST" });
  expect(await holderLeaving()).toMatchObject({ rows: [], total: 0 });
});

test("lists the sooner leaver first and pages on to the next", async ({ orm, seed }) => {
  const { sam, joe, phone, laptop, desk, holderLeaving } = await samsKit(orm, seed);
  await seedEmploymentEnd(orm, sam.id, SAM_LEAVES);
  await seedEmploymentEnd(orm, joe.id, "2026-01-31");

  const first = await holderLeaving(undefined, null);
  const second = await holderLeaving(undefined, first.endCursor);
  const third = await holderLeaving(undefined, second.endCursor);

  expect(first.rows).toEqual([[desk.id, "2026-01-31"]]);
  expect([second.rows[0]![0], third.rows[0]![0]].sort()).toEqual([laptop.id, phone.id].sort());
});

test("shows a holder only their own leaving assets, and a line manager only their reports'", async ({
  orm,
  seed,
}) => {
  const { as, sam, laptop, phone, desk, joe, holderLeaving } = await samsKit(orm, seed);
  await seedEmploymentEnd(orm, sam.id, SAM_LEAVES);
  await seedEmploymentEnd(orm, joe.id, SAM_LEAVES);
  const lineManager = await seed.employee();
  await seed.manager(joe.id, lineManager.id);

  const asSam = await holderLeaving(await as("EMPLOYEE", sam.id));
  const asLineManager = await holderLeaving(await as("EMPLOYEE", lineManager.id));
  const asColleague = await holderLeaving(await as("EMPLOYEE"));

  expect(asSam.rows.map(([id]) => id).sort()).toEqual([laptop.id, phone.id].sort());
  expect(asLineManager.rows).toEqual([[desk.id, SAM_LEAVES]]);
  expect(asColleague).toMatchObject({ rows: [], total: 0 });
});

test("hides the leaving day of a holder the reader may not read as an employee", async ({
  orm,
  seed,
}) => {
  const { module, sam, holderLeaving } = await samsKit(orm, seed);
  await seedEmploymentEnd(orm, sam.id, SAM_LEAVES);
  const managerWithoutPeople = signedIn(orm, {
    employeeId: (await seed.employee()).id,
    grants: module.permissions.profiles!.find(({ key }) => key === "inventory.MANAGER")!.grants,
  });

  expect(await holderLeaving(managerWithoutPeople)).toMatchObject({ rows: [], total: 0 });
});

test("reads an asset's leaving day, and none for an asset in stock", async ({ orm, seed }) => {
  const { ports, manager, sam, laptop, addAsset } = await samsKit(orm, seed);
  await seedEmploymentEnd(orm, sam.id, SAM_LEAVES);
  const stock = await addAsset(manager, { name: "Monitor" });

  const rows = await ports.readRecordsByIds(manager, "inventory.Asset", [laptop.id, stock.id]);

  expect(rows.map(({ values }) => values.leavingOn)).toEqual([SAM_LEAVES, null]);
});

test("exports Holder leaving with a Leaving on column", async ({ orm, seed }) => {
  const { ports, manager, sam, laptop } = await samsKit(orm, seed);
  await seedEmploymentEnd(orm, sam.id, SAM_LEAVES);

  const csv = await ports.exportRecords(manager, "inventory.Asset", {
    filter: HOLDER_LEAVING,
    order: { field: "leavingOn", direction: "ASC" },
    fields: ["title", "leavingOn"],
  });

  expect(csv.text.replace(/^\uFEFF/, "").split(/\r?\n/)).toContain(
    `Laptop · ${laptop.tag},${SAM_LEAVES}`,
  );
});

test("shows a past leaving day in red", () => {
  expect(ASSET_FIELDS.find(({ name }) => name === "leavingOn")).toMatchObject({
    kind: "date",
    pastTone: "NEGATIVE",
  });
});
