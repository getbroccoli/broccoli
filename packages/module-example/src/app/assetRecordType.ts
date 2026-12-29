import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  listRecords,
  type PortRecord,
  recordCustomFields,
  type RecordPort,
  recordPropertyReach,
  recordStorage,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  exampleAssets,
  exampleItems,
  type Asset,
  assetRepository,
  itemRepository,
  type Points,
} from "../db";
import { ITEM, itemProperty } from "./itemRecordType";

/** Assets' permission object; an asset is about nobody. */
export const ASSET = "acme.example.asset";

export function assetRecordType(orm: Orm): RecordTypeRegistration {
  const assets = assetRepository(orm);
  const items = itemRepository(orm);
  const property = itemProperty(orm);
  const storage = recordStorage({
    table: exampleAssets,
    id: exampleAssets.id,
    columns: { name: exampleAssets.name },
  });
  // One query for every asset's points, however many are read.
  const withPoints = async (ctx: SecurityContext, records: PortRecord[]) => {
    const ids = records.map(({ id }) => id);
    if (ids.length === 0) return records;
    const reach = await recordPropertyReach(ctx, property, ITEM, "read");
    if (reach.unnamedScope === "none" && reach.values.every(({ scope }) => scope === "none")) {
      return records.map((record) => pointedRecord(record));
    }
    const points = await items.pointsByAsset(
      ids,
      reach.condition(property.expression, exampleItems.assigneeId),
    );
    return records.map((record) => pointedRecord(record, points.get(record.id)));
  };
  const port: RecordPort = {
    label: "Asset",
    labelPlural: "Assets",
    title: "name",
    fields: ASSET_FIELDS,
    storage,
    list: async (ctx, args) => {
      const page = await listRecords(ctx, args, {
        db: orm,
        storage,
        title: exampleAssets.name,
        scope: { object: ASSET },
        fields: ASSET_FIELDS,
        customFields: exampleAssets.fields,
        toRecord: assetRecord,
      });
      const nodes = await withPoints(
        ctx,
        page.edges.map(({ node }) => node),
      );
      return { ...page, edges: page.edges.map((edge, i) => ({ ...edge, node: nodes[i]! })) };
    },
    read: async (ctx, ids, tx) => {
      const readable = await ctx.recordScope(ASSET, "read");
      const found = await assetRepository(tx ?? orm).findByIds(ids, readable);
      const records = await withPoints(ctx, found.map(assetRecord));
      return new Map(records.map((record) => [record.id, record]));
    },
  };
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    // No reader to sum points for: loaded assets carry their name only.
    loadRecords: async (ids) =>
      new Map((await assets.findByIds(ids)).map((asset) => [asset.id, assetRecord(asset)])),
    subjectsOf: async (ids, tx) =>
      new Map((await assetRepository(tx ?? orm).findByIds(ids)).map(({ id }) => [id, "public"])),
    permissions: { object: ASSET, editableFields: ["name"] },
    create: { fields: ["name"] },
    colour: true,
    customFields: recordCustomFields({
      port,
      id: exampleAssets.id,
      column: exampleAssets.fields,
    }),
    port,
  };
}

const ASSET_FIELDS: FieldDescription[] = [
  {
    name: "name",
    label: "Name",
    kind: "text",
    required: true,
    maxLength: 100,
    filterable: true,
  },
  { name: "pointsDone", label: "Points done", kind: "number" },
  { name: "pointsTotal", label: "Points", kind: "number" },
];

function assetRecord(asset: Asset): PortRecord {
  return { id: asset.id, title: asset.name, values: { name: asset.name } };
}

function pointedRecord(record: PortRecord, { done, total }: Points = { done: 0, total: 0 }) {
  return { ...record, values: { ...record.values, pointsDone: done, pointsTotal: total } };
}
