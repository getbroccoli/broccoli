import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  listRecords,
  type PortRecord,
  recordCustomFields,
  type RecordPort,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { exampleAssets, type Asset, assetRepository, itemRepository, type Points } from "../db";

/** Assets' permission object; an asset is about nobody. */
export const ASSET = "acme.example.asset";
/** Items' permission object: an asset's points count only the items its reader may read. */
const ITEM = "acme.example.item";

export function assetRecordType(orm: Orm): RecordTypeRegistration {
  const assets = assetRepository(orm);
  const items = itemRepository(orm);
  // One query for every asset's points, however many are read.
  const withPoints = async (ctx: SecurityContext, records: PortRecord[]) => {
    const ids = records.map(({ id }) => id);
    const points = await items.pointsByAsset(ids, await ctx.recordScope(ITEM, "read"));
    return records.map((record) => pointedRecord(record, points.get(record.id)));
  };
  const port: RecordPort = {
    label: "Asset",
    labelPlural: "Assets",
    title: "name",
    fields: ASSET_FIELDS,
    list: async (ctx, args) => {
      const page = await listRecords(ctx, args, {
        db: orm,
        table: exampleAssets,
        id: exampleAssets.id,
        title: exampleAssets.name,
        scope: { object: ASSET },
        fields: ASSET_FIELDS,
        columns: { name: exampleAssets.name },
        customFields: exampleAssets.fields,
        toRecord: assetRecord,
      });
      const nodes = await withPoints(
        ctx,
        page.edges.map(({ node }) => node),
      );
      return { ...page, edges: page.edges.map((edge, i) => ({ ...edge, node: nodes[i]! })) };
    },
    read: async (ctx, ids) => {
      const found = await assets.findByIds(ids, await ctx.recordScope(ASSET, "read"));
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
    subjectsOf: async (ids) =>
      new Map((await assets.findByIds(ids)).map(({ id }) => [id, "public"])),
    permissions: { object: ASSET, editableFields: ["name"] },
    customFields: recordCustomFields({
      port,
      id: exampleAssets.id,
      column: exampleAssets.fields,
    }),
    port,
  };
}

const ASSET_FIELDS: FieldDescription[] = [
  { name: "name", label: "Name", kind: "text", filterable: true },
  { name: "pointsDone", label: "Points done", kind: "number" },
  { name: "pointsTotal", label: "Points", kind: "number" },
];

function assetRecord(asset: Asset): PortRecord {
  return { id: asset.id, title: asset.name, values: { name: asset.name } };
}

function pointedRecord(record: PortRecord, { done, total }: Points = { done: 0, total: 0 }) {
  return { ...record, values: { ...record.values, pointsDone: done, pointsTotal: total } };
}
