import { signedIn } from "@getbroccoli/api/testing";
import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import { PERMISSION_PROFILES, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  createRecordHistoryReaderService,
  expect,
  inventory,
  test,
  type TestSeed,
  testTransactor,
} from "#test/support";
import { CATEGORY } from "../domain";

const TODAY = todayInLondon();
const EARLIER = addDays(TODAY, -20);
const RETURNED = addDays(TODAY, -10);
const YESTERDAY = addDays(TODAY, -1);
const INSTRUCTIONS = "Hold power for 10 seconds, then press it again.";
const PRICE = { minor: "189900", currency: "GBP" };

/**
 * Aisha holds a laptop Sam held before and an office key. Joe, also on Tom's team, holds an
 * overdue Dell. Tom holds a phone. Priya holds nothing. Olivia keeps the catalogue.
 */
async function desk(orm: Orm, seed: TestSeed) {
  await seed.mailSettings();
  const kit = await inventory(orm, seed);
  const { as, call, ports, records } = kit;
  const olivia = await as("inventory.MANAGER");
  const tomEmployee = await seed.employee({ firstName: "Tom", lastName: "Hughes" });
  const aishaEmployee = await seed.employee({ firstName: "Aisha", lastName: "Begum" });
  const joeEmployee = await seed.employee({ firstName: "Joe", lastName: "Patel" });
  const samEmployee = await seed.employee({ firstName: "Sam", lastName: "Carter" });
  const priyaEmployee = await seed.employee({ firstName: "Priya", lastName: "Shah" });
  await seed.manager(aishaEmployee.id, tomEmployee.id);
  await seed.manager(joeEmployee.id, tomEmployee.id);
  const london = await seed.location("London office");
  const plain = async (name: string, tag: string) => {
    const created = (await call(olivia, "inventory.addModel", {
      name,
      category: CATEGORY.OTHER,
    })) as { id: string };
    return (await call(olivia, "inventory.addAsset", { model: created.id, tag })) as {
      id: string;
      tag: string;
    };
  };
  const model = (await call(olivia, "inventory.addModel", {
    name: "MacBook Air 13",
    category: CATEGORY.ELECTRONIC_DEVICE,
    supportContact: "it@acme.co.uk",
  })) as { id: string };
  await testTransactor(orm)((tx) =>
    records.saveField(olivia, tx, {
      recordType: "inventory.Model",
      recordId: model.id,
      field: "supportInstructions",
      value: INSTRUCTIONS,
    }),
  );
  const laptop = (await call(olivia, "inventory.addAsset", {
    model: model.id,
    tag: "00057",
    purchasePrice: PRICE,
  })) as { id: string; tag: string };
  const key = await plain("Office key", "00091");
  const dell = await plain("Dell XPS 13", "00063");
  const phone = await plain("Phone", "00070");
  const handOut = (assetId: string, holder: string, extra: Record<string, unknown> = {}) =>
    call(olivia, "inventory.handOut", { assetId, holder, conditionOut: "GOOD", ...extra });
  await handOut(laptop.id, samEmployee.id, { from: EARLIER });
  await call(olivia, "inventory.takeBack", {
    assetId: laptop.id,
    outcome: "RETURNED",
    until: RETURNED,
    conditionIn: "GOOD",
    location: london.id,
  });
  await handOut(laptop.id, aishaEmployee.id, { from: addDays(RETURNED, 1) });
  await handOut(key.id, aishaEmployee.id);
  await handOut(dell.id, joeEmployee.id, { from: EARLIER, returnBy: YESTERDAY });
  await handOut(phone.id, tomEmployee.id);
  const assetIds = (
    ctx: SecurityContext,
    filter: NonNullable<Parameters<typeof ports.listRecords>[2]["filter"]>,
  ) =>
    ports
      .listRecords(ctx, "inventory.Asset", { filter })
      .then((page) => page.edges.map(({ node }) => node.id));
  const historyOf = async (ctx: SecurityContext) => {
    const history = createRecordHistoryReaderService(orm, kit.registry);
    const lines = (await history.readHistory(ctx, "inventory.Asset", laptop.id, {})).edges;
    return history.hideOutOfScopeReferences(
      ctx,
      lines.map(({ node }) => node),
    );
  };
  const holdingHolders = async (ctx: SecurityContext) =>
    (
      await ports.listRecords(ctx, "inventory.Holding", {
        filter: [{ field: "asset", inJson: [laptop.id] }],
      })
    ).edges.map(({ node }) => node.values.holder);
  return {
    ...kit,
    olivia,
    tom: await as("EMPLOYEE", tomEmployee.id),
    aisha: await as("EMPLOYEE", aishaEmployee.id),
    joe: await as("EMPLOYEE", joeEmployee.id),
    priya: await as("EMPLOYEE", priyaEmployee.id),
    modelId: model.id,
    laptop,
    key,
    dell,
    phone,
    aishaId: aishaEmployee.id,
    samId: samEmployee.id,
    assetIds,
    historyOf,
    holdingHolders,
  };
}

test("Aisha sees her laptop's support instructions and no purchase price", async ({
  orm,
  seed,
}) => {
  const { service, ports, aisha, laptop } = await desk(orm, seed);

  const opened = await service.open(aisha, `/my-inventory/${laptop.tag}`);
  const [row] = await ports.readRecordsByIds(aisha, "inventory.Asset", [laptop.id]);
  const spec = JSON.stringify(opened!.spec);

  expect(opened).toMatchObject({
    path: "/my-inventory/:asset",
    trail: [{ title: "Inventory", address: "/my-inventory" }],
  });
  expect(opened!.state.route).toMatchObject({ asset: { id: laptop.id } });
  expect(spec).toContain("Support");
  expect(spec).toContain("Manuals on the model page");
  expect(spec).not.toContain("purchasePrice");
  expect(row!.values.supportContact).toBe("it@acme.co.uk");
  expect(row!.values.supportInstructions).toBe(INSTRUCTIONS);
  expect(row!.values.purchasePrice).toBeNull();
});

test("Tom sees his reports' assets under My team and not his own", async ({ orm, seed }) => {
  const { ports, tom, laptop, key, dell, phone, assetIds } = await desk(orm, seed);

  const team = await ports.listRecords(tom, "inventory.Asset", {
    filter: [{ field: "heldByYourReport", equalsJson: true }],
  });
  const overdue = await assetIds(tom, [
    { field: "heldByYourReport", equalsJson: true },
    { field: "status", inJson: ["ASSIGNED"] },
    { field: "returnBy", fromJson: null, toJson: TODAY },
    { field: "returnBy", notInJson: [TODAY] },
  ]);

  expect(team.edges.map(({ node }) => node.id).sort()).toEqual([laptop.id, key.id, dell.id].sort());
  expect(await team.totalCount()).toBe(3);
  expect(team.edges.every(({ node }) => node.values.heldByYourReport === true)).toBe(true);
  expect(overdue).toEqual([dell.id]);
  expect(await assetIds(tom, [{ field: "holder", isMe: true }])).toEqual([phone.id]);
});

test("Aisha and Joe see only what they hold, and Joe has no team rows", async ({ orm, seed }) => {
  const { aisha, joe, laptop, key, dell, assetIds } = await desk(orm, seed);

  expect((await assetIds(aisha, [{ field: "holder", isMe: true }])).sort()).toEqual(
    [laptop.id, key.id].sort(),
  );
  expect(await assetIds(joe, [{ field: "holder", isMe: true }])).toEqual([dell.id]);
  expect(await assetIds(joe, [{ field: "heldByYourReport", equalsJson: true }])).toEqual([]);
});

test("Priya sees nothing of Aisha's laptop", async ({ orm, seed }) => {
  const { service, ports, call, priya, aisha, laptop, historyOf } = await desk(orm, seed);

  const listed = await ports.listRecords(priya, "inventory.Asset", {});
  const holdings = await ports.listRecords(priya, "inventory.Holding", {
    filter: [{ field: "asset", inJson: [laptop.id] }],
  });

  expect(await service.open(priya, `/my-inventory/${laptop.tag}`)).toBeNull();
  expect(await service.open(priya, `/inventory/assets/${laptop.id}`)).toBeNull();
  expect(await service.open(aisha, "/my-inventory/missing")).toBeNull();
  expect(listed.edges).toEqual([]);
  expect(await listed.totalCount()).toBe(0);
  expect(await ports.readRecordsByIds(priya, "inventory.Asset", [laptop.id])).toEqual([]);
  expect(holdings.edges).toEqual([]);
  expect(
    (
      await ports.listRecords(priya, "inventory.Asset", {
        filter: [{ field: "heldByYourReport", equalsJson: true }],
      })
    ).edges,
  ).toEqual([]);
  await expect(historyOf(priya)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    call(priya, "inventory.openAssetModel", { assetId: laptop.id }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("Aisha and Tom see no earlier holder, and Olivia does", async ({ orm, seed }) => {
  const { aisha, tom, olivia, aishaId, samId, historyOf, holdingHolders } = await desk(orm, seed);

  const namesSam = (
    lines: {
      reason: string | null;
      changes: {
        field: string;
        newValue: string | null;
        oldValue: string | null;
        newLabel?: string | null;
        oldLabel?: string | null;
      }[];
    }[],
  ) =>
    lines.some(
      (line) =>
        line.reason?.includes("Sam") ||
        line.changes.some(
          (change) =>
            change.field === "holder" &&
            (change.newValue === samId ||
              change.oldValue === samId ||
              change.newLabel === "Sam Carter" ||
              change.oldLabel === "Sam Carter"),
        ),
    );

  expect(namesSam(await historyOf(aisha))).toBe(false);
  expect(namesSam(await historyOf(tom))).toBe(false);
  expect(namesSam(await historyOf(olivia))).toBe(true);
  expect(await holdingHolders(aisha)).toEqual([aishaId]);
  expect(await holdingHolders(tom)).toEqual([aishaId]);
});

test("Hides a model without its read grant, including through an asset", async ({ orm, seed }) => {
  const { aishaId, laptop, modelId, ports, records } = await desk(orm, seed);
  const reader = signedIn(orm, {
    employeeId: aishaId,
    grants: [
      ...PERMISSION_PROFILES.EMPLOYEE.grants,
      {
        key: "inventory.asset.read.all",
        object: "inventory.asset",
        actions: ["read"],
        scope: "all",
      },
    ],
  });
  const [asset] = await ports.readRecordsByIds(reader, "inventory.Asset", [laptop.id]);
  const listed = (await ports.listRecords(reader, "inventory.Asset", {})).edges.find(
    ({ node }) => node.id === laptop.id,
  );
  const modelRead = await records.read(reader, "inventory.Model", [modelId]);
  const denied = ports.listRecords(reader, "inventory.Model", {});

  expect([asset?.id, listed?.node.id]).toEqual([laptop.id, laptop.id]);
  expect(asset!.values).toMatchObject({ supportContact: null, supportInstructions: null });
  expect(listed!.node.values).toMatchObject({ supportContact: null, supportInstructions: null });
  expect(modelRead.size).toBe(0);
  await expect(denied).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("Keeps another employee's holding out of reads, lists, totals and history", async ({
  orm,
  seed,
}) => {
  const kit = await desk(orm, seed);
  const { aisha, olivia, aishaId, laptop, dell, ports, records, registry, transact } = kit;
  const holdingPage = await ports.listRecords(olivia, "inventory.Holding", {});
  const holdings = holdingPage.edges.map(({ node }) => node);
  const aishaHolding = holdings.find(
    ({ values }) => values.asset === laptop.id && values.holder === aishaId,
  )!;
  const joeHolding = holdings.find(({ values }) => values.asset === dell.id)!;
  await transact((tx) =>
    records.trusted(tx).appendHistory(olivia, {
      recordType: "inventory.Holding",
      operation: "UPDATED",
      cause: { kind: "inventory.handed_out" },
      records: [
        { recordId: aishaHolding.id, changes: [{ field: "notes", oldValue: null, newValue: "A" }] },
        { recordId: joeHolding.id, changes: [{ field: "notes", oldValue: null, newValue: "J" }] },
      ],
    }),
  );
  const history = createRecordHistoryReaderService(orm, registry);
  const mixedIds = [aishaHolding.id, joeHolding.id];
  const read = await records.read(aisha, "inventory.Holding", mixedIds);
  const rows = await ports.readRecordsByIds(aisha, "inventory.Holding", mixedIds);
  const page = await ports.listRecords(aisha, "inventory.Holding", { first: 1 });
  const histories = await history.readHistories(aisha, "inventory.Holding", mixedIds, {});
  const loaded = await history.readRecords(aisha, "inventory.Holding", mixedIds);
  await expect(
    history.readHistory(aisha, "inventory.Holding", joeHolding.id, {}),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });

  expect([...read.keys()]).toEqual([aishaHolding.id]);
  expect(rows.map(({ id }) => id)).toEqual([aishaHolding.id]);
  expect(page.edges.map(({ node }) => node.id)).toEqual([aishaHolding.id]);
  expect(await page.totalCount()).toBe(2);
  expect([...histories.keys()]).toEqual([aishaHolding.id]);
  expect([...loaded.keys()]).toEqual([aishaHolding.id]);
});

test("an inventory manager's assets are never held by their report", async ({ orm, seed }) => {
  const { ports, olivia } = await desk(orm, seed);

  const page = await ports.listRecords(olivia, "inventory.Asset", {});

  expect(page.edges.length).toBeGreaterThan(0);
  expect(page.edges.every(({ node }) => node.values.heldByYourReport === false)).toBe(true);
});

test("the holder opens the laptop's model and another employee cannot", async ({ orm, seed }) => {
  const { call, aisha, priya, laptop, modelId } = await desk(orm, seed);

  expect(await call(aisha, "inventory.openAssetModel", { assetId: laptop.id })).toEqual({
    model: modelId,
  });
  await expect(
    call(priya, "inventory.openAssetModel", { assetId: laptop.id }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});
