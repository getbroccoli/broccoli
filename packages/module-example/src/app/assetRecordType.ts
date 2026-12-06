import { parseUuid } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";
import {
  type FieldDescription,
  listRecords,
  type PortRecord,
  type RecordTypeRegistration,
} from "@broccoli/sdk/records";

import { exampleAssets, type Asset, assetRepository } from "../db";

/** Assets' permission object; an asset is about nobody. */
const ASSET = "acme.example.asset";

export function assetRecordType(orm: Orm): RecordTypeRegistration {
  const assets = assetRepository(orm);
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await assets.findByIds(ids)).map((asset) => [asset.id, assetRecord(asset)])),
    subjectsOf: async (ids) =>
      new Map((await assets.findByIds(ids)).map(({ id }) => [id, "public"])),
    permissions: { object: ASSET, editableFields: [] },
    port: {
      label: "Asset",
      labelPlural: "Assets",
      title: "name",
      fields: ASSET_FIELDS,
      list: (ctx, args) =>
        listRecords(ctx, args, {
          db: orm,
          table: exampleAssets,
          id: exampleAssets.id,
          title: exampleAssets.name,
          scope: { object: ASSET },
          fields: ASSET_FIELDS,
          columns: { name: exampleAssets.name },
          toRecord: assetRecord,
        }),
      read: async (ctx, ids) => {
        const found = await assets.findByIds(ids, await ctx.recordScope(ASSET, "read"));
        return new Map(found.map((asset) => [asset.id, assetRecord(asset)]));
      },
    },
  };
}

const ASSET_FIELDS: FieldDescription[] = [
  { name: "name", label: "Name", kind: "text", filterable: true },
];

function assetRecord(asset: Asset): PortRecord {
  return { id: asset.id, title: asset.name, values: { name: asset.name } };
}
