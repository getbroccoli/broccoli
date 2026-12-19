import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import { type Orm, sql } from "@getbroccoli/sdk/db";
import { moneyJson, parseMoney } from "@getbroccoli/sdk/money";
import {
  countRecords,
  listRecords,
  type PortRecord,
  type RecordCondition,
  recordCustomFields,
  type RecordListSource,
  type RecordPort,
  recordStorage,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import { inRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { type Asset, assetRepository, inventoryAssets, inventoryModels } from "../db";
import { ASSET_FIELDS, EDITABLE_ASSET_FIELDS, PURCHASE_PRICE } from "./assetFields";
import { ASSET } from "./names";

/**
 * A stock asset's subject: nobody's id, so only a scope on "all" reaches it, where a public record
 * would reach every reader.
 */
const IN_STOCK_SUBJECT = "00000000-0000-0000-0000-000000000000";

/** A reader short of "all" reads only held assets, never the stock. */
const HELD: RecordCondition = { field: "holder", isEmpty: false };

export function assetRecordType(orm: Orm): RecordTypeRegistration {
  const assets = assetRepository(orm);
  const storage = recordStorage({
    table: inventoryAssets,
    id: inventoryAssets.id,
    columns: {
      title: inventoryAssets.title,
      tag: inventoryAssets.tag,
      model: inventoryAssets.modelId,
      serialNumber: inventoryAssets.serialNumber,
      status: inventoryAssets.status,
      condition: inventoryAssets.condition,
      holder: inventoryAssets.holderId,
      holderSince: inventoryAssets.holderSince,
      returnBy: inventoryAssets.returnBy,
      location: inventoryAssets.locationId,
      purchaseDate: inventoryAssets.purchaseDate,
      warrantyUntil: inventoryAssets.warrantyUntil,
      notes: inventoryAssets.notes,
    },
    money: {
      [PURCHASE_PRICE]: {
        minor: inventoryAssets.purchasePriceMinor,
        currency: inventoryAssets.purchasePriceCurrency,
      },
    },
    expressions: {
      category: sql`(select ${inventoryModels.categoryId} from ${inventoryModels} where ${inventoryModels.id} = ${inventoryAssets.modelId})`,
    },
  });
  const source: RecordListSource<typeof inventoryAssets> = {
    db: orm,
    storage,
    title: inventoryAssets.title,
    titleField: "title",
    scope: { object: ASSET, subject: inventoryAssets.holderId },
    fields: ASSET_FIELDS,
    customFields: inventoryAssets.fields,
    toRecord: assetRecord,
  };
  const port: RecordPort = {
    label: "Asset",
    labelPlural: "Assets",
    title: "title",
    fields: ASSET_FIELDS,
    storage,
    list: async (ctx, args) => {
      const filter = (await readsEveryAsset(ctx)) ? args.filter : [...(args.filter ?? []), HELD];
      const page = await listRecords<typeof inventoryAssets>(ctx, { ...args, filter }, source);
      const shown = await priceShown(ctx);
      return { ...page, edges: page.edges.map((edge) => ({ ...edge, node: shown(edge.node) })) };
    },
    count: async (ctx, args) => {
      const filter = (await readsEveryAsset(ctx)) ? args.filter : [...(args.filter ?? []), HELD];
      return countRecords<typeof inventoryAssets>(ctx, { ...args, filter }, source);
    },
    read: async (ctx, ids) => {
      const scope = await ctx.recordScope(ASSET, "read");
      if (scope === "none") return new Map();
      const readable =
        scope === "all"
          ? undefined
          : inRecordScope(
              scope.filter((subject) => subject !== "public"),
              inventoryAssets.holderId,
            );
      const shown = await priceShown(ctx);
      const found = await assets.findByIds(assetIds(ids), readable);
      return new Map(found.map((asset) => [asset.id, shown(assetRecord(asset))]));
    },
  };
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map(
        (await assets.findByIds(assetIds(ids))).map((asset) => [asset.id, assetRecord(asset)]),
      ),
    subjectsOf: async (ids) =>
      new Map(
        (await assets.findByIds(assetIds(ids))).map(({ id, holderId }) => [
          id,
          holderId ?? IN_STOCK_SUBJECT,
        ]),
      ),
    permissions: { object: ASSET, editableFields: EDITABLE_ASSET_FIELDS },
    hiddenFields: async (ctx, ids) =>
      new Map((await seesPrice(ctx)) ? [] : ids.map((id) => [id, new Set([PURCHASE_PRICE])])),
    fieldSaved: async (_ctx, tx, { recordId, field, newValue }) => {
      if (field === "model") await assetRepository(tx).retitle({ id: recordId });
      if (field === PURCHASE_PRICE && (parseMoney(newValue)?.minor ?? 0n) < 0n) {
        throw new ApplicationError("INVALID_INPUT", "A purchase price can't be below zero.");
      }
    },
    customFields: recordCustomFields({
      port,
      id: inventoryAssets.id,
      column: inventoryAssets.fields,
    }),
    attachments: true,
    labels: true,
    port,
  };
}

async function readsEveryAsset(ctx: SecurityContext): Promise<boolean> {
  return (await ctx.recordScope(ASSET, "read")) === "all";
}

/** Only whoever may update every asset reads its purchase price. */
async function seesPrice(ctx: SecurityContext): Promise<boolean> {
  return (await ctx.recordScope(ASSET, "update")) === "all";
}

async function priceShown(ctx: SecurityContext): Promise<(record: PortRecord) => PortRecord> {
  if (await seesPrice(ctx)) return (record) => record;
  return (record) => {
    const values = { ...record.values };
    delete values[PURCHASE_PRICE];
    return { ...record, values };
  };
}

function assetRecord(asset: Asset): PortRecord {
  return {
    id: asset.id,
    title: asset.title,
    values: {
      title: asset.title,
      tag: asset.tag,
      model: asset.modelId,
      serialNumber: asset.serialNumber,
      status: asset.status,
      condition: asset.condition,
      holder: asset.holderId,
      holderSince: asset.holderSince,
      returnBy: asset.returnBy,
      location: asset.locationId,
      purchaseDate: asset.purchaseDate,
      [PURCHASE_PRICE]:
        asset.purchasePriceMinor === null
          ? null
          : moneyJson({ minor: asset.purchasePriceMinor, currency: asset.purchasePriceCurrency! }),
      warrantyUntil: asset.warrantyUntil,
      notes: asset.notes,
    },
  };
}

function assetIds(ids: readonly string[]): string[] {
  return ids.flatMap((id) => parseUuid(id) ?? []);
}
