import type { Orm } from "@getbroccoli/sdk/db";
import { eq } from "@getbroccoli/sdk/db";
import type { RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  createRecordHistoryReaderService,
  expect,
  handOut,
  inventory,
  test,
  type TestSeed,
} from "#test/support";
import { inventoryAssets, inventoryHoldings } from "../db";

const NOTE = "Third laptop broken this year. Replace with a cheap one.";
const RECORD_TYPES = ["inventory.Asset", "inventory.Holding"] as const;

test("the inventory manager reads the notes of an asset and of its holding everywhere", async ({
  orm,
  seed,
}) => {
  const kit = await notedLaptop(orm, seed);

  for (const recordType of RECORD_TYPES) {
    expect(await notesShown(orm, kit, kit.keeper, recordType)).toEqual({
      list: [NOTE],
      byId: [NOTE],
      recordView: [NOTE],
      handle: [NOTE],
      history: [NOTE],
      inExport: true,
    });
  }
});

test.for(["holder", "holdersManager"] as const)(
  "the %s reads the asset and its holding without the notes",
  async (reader, { orm, seed }) => {
    const kit = await notedLaptop(orm, seed);

    for (const recordType of RECORD_TYPES) {
      expect(await notesShown(orm, kit, kit[reader], recordType)).toEqual({
        list: [null],
        byId: [null],
        recordView: [null],
        handle: [null],
        history: [null],
        inExport: false,
      });
    }
  },
);

test("nobody finds, filters, sorts or groups by notes", async ({ orm, seed }) => {
  const { ports, holder, agentTools } = await notedLaptop(orm, seed);

  for (const recordType of RECORD_TYPES) {
    const list = (args: Parameters<typeof ports.listRecords>[2]) =>
      ports.listRecords(holder, recordType, args);
    await expect(list({ filter: [{ field: "notes", inJson: [NOTE] }] })).rejects.toThrow();
    await expect(list({ filter: [{ field: "notes", isEmpty: false }] })).rejects.toThrow();
    await expect(list({ order: { field: "notes", direction: "ASC" } })).rejects.toThrow();
    await expect(ports.groupRecords(holder, recordType, { field: "notes" })).rejects.toThrow();
  }
  const searched = await ports.listRecords(holder, "inventory.Asset", { search: "cheap one" });
  const found = await agentTools.findAssets(holder, { query: "cheap one" });

  expect(searched.edges).toEqual([]);
  expect(found.assets).toEqual([]);
});

test("the holder's agent and asset page carry no notes", async ({ orm, seed }) => {
  const { service, agentTools, holder, asset } = await notedLaptop(orm, seed);

  const mine = await agentTools.listMyAssets(holder);
  const found = await agentTools.findAssets(holder, { query: asset.tag });
  const page = await service.open(holder, `/inventory/assets/${asset.id}`);

  expect(mine.assets).toHaveLength(1);
  expect(JSON.stringify([mine, found, page])).not.toContain(NOTE);
});

/** Aisha, on Tom's team, holds a laptop; it and her holding carry a note, in their history too. */
async function notedLaptop(orm: Orm, seed: TestSeed) {
  const kit = await inventory(orm, seed);
  const keeper = await kit.as("inventory.MANAGER");
  const tom = await seed.employee();
  const aisha = await seed.employee();
  await seed.manager(aisha.id, tom.id);
  const asset = await kit.addAsset(keeper, { name: "MacBook Pro" });
  await handOut(orm, asset.id, aisha.id);
  await orm.update(inventoryAssets).set({ notes: NOTE }).where(eq(inventoryAssets.id, asset.id));
  const [holding] = await orm
    .update(inventoryHoldings)
    .set({ notes: NOTE })
    .where(eq(inventoryHoldings.assetId, asset.id))
    .returning();
  const ids = { "inventory.Asset": asset.id, "inventory.Holding": holding!.id };
  await kit.transact(async (tx) => {
    for (const recordType of RECORD_TYPES) {
      await kit.records.trusted(tx).appendHistory(keeper, {
        recordType,
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [
          {
            recordId: ids[recordType],
            changes: [{ field: "notes", oldValue: null, newValue: NOTE }],
          },
        ],
      });
    }
  });
  return {
    ...kit,
    asset,
    ids,
    keeper,
    holder: await kit.as("EMPLOYEE", aisha.id),
    holdersManager: await kit.as("EMPLOYEE", tom.id),
  };
}

/** The notes `reader` gets from each way a record's values leave the server. */
async function notesShown(
  orm: Orm,
  { ports, records, registry, ids }: Awaited<ReturnType<typeof notedLaptop>>,
  reader: SecurityContext,
  recordType: RecordType & keyof typeof ids,
) {
  const id = ids[recordType];
  const history = createRecordHistoryReaderService(orm, registry);
  const page = await ports.listRecords(reader, recordType, {});
  const lines = (await history.readHistory(reader, recordType, id, {})).edges;
  const shown = await history.hideOutOfScopeReferences(
    reader,
    lines.map(({ node }) => node),
  );
  const noteOf = (record: unknown) =>
    (record as { values: Record<string, unknown> }).values.notes ?? null;
  return {
    list: page.edges.map(({ node }) => noteOf(node)),
    byId: (await ports.readRecordsByIds(reader, recordType, [id])).map(noteOf),
    recordView: [...(await history.readRecords(reader, recordType, [id])).values()].map(noteOf),
    handle: [...(await records.read(reader, recordType, [id])).values()].map(noteOf),
    history: shown
      .flatMap(({ changes }) => changes)
      .filter(({ field }) => field === "notes")
      .map(({ newValue }) => newValue),
    inExport: (await ports.exportRecords(reader, recordType, { fields: ["notes"] })).text.includes(
      NOTE,
    ),
  };
}
