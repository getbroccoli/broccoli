import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation, type Tx } from "@getbroccoli/sdk/db";
import { parseMoney } from "@getbroccoli/sdk/money";
import type { PageActionRegistration, PageActionShownWhen } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type Asset, assetRepository, modelRepository } from "../db";
import { ASSET_CONDITIONS, ASSET_STATUSES, type AssetStatus, statusChangeRefusal } from "../domain";
import { requireEvery, requireHolderInReach } from "./access";
import { nextFreeTag, savingTag } from "./assetTag";
import { ASSET, ASSET_RECORD_TYPE } from "./names";
import { openAssetModel } from "./openAssetModel";

/** A tag as the page sends it. A cleared field arrives as null and is an empty tag. */
const TAG = z
  .string()
  .trim()
  .max(40, "Tag can have at most 40 characters.")
  .nullish()
  .transform((tag) => tag ?? "");

export const ADD_ASSET_PARAMS = z.strictObject({
  model: z.uuid("Choose a model."),
  tag: z.string().trim().max(40, "Tag can have at most 40 characters.").nullish(),
  serialNumber: z
    .string()
    .trim()
    .max(200, "Serial number can have at most 200 characters.")
    .nullish(),
  location: z.uuid().nullish(),
  purchaseDate: z.iso.date().nullish(),
  purchasePrice: z
    .unknown()
    .transform((value, check) => {
      if (value == null) return null;
      const price = parseMoney(value);
      if (price && price.minor >= 0n) return price;
      check.addIssue({
        code: "custom",
        message: price
          ? "A purchase price can't be below zero."
          : "Enter a price in a known currency.",
      });
      return z.NEVER;
    })
    .optional()
    .describe(
      'The price in minor units and its currency: {"minor":"18640","currency":"GBP"} is £186.40.',
    ),
});
type AddAssetParams = z.infer<typeof ADD_ASSET_PARAMS>;

/** An asset as Add asset or an import row states it, before a holder is applied. */
export type AssetDraft = AddAssetParams & {
  condition?: (typeof ASSET_CONDITIONS)[number] | null;
  warrantyUntil?: string | null;
  notes?: string | null;
};

const SET_TAG_PARAMS = z.strictObject({ assetId: z.uuid(), tag: TAG });
const SET_LOCATION_PARAMS = z.strictObject({
  assetId: z.uuid(),
  location: z.uuid().nullish(),
});
const SET_STATUS_PARAMS = z.strictObject({ assetId: z.uuid(), status: z.enum(ASSET_STATUSES) });
const ASSET_ID_PARAMS = z.strictObject({ assetId: z.uuid() });

/** An asset neither reserved nor handed out: only then can its status be set or the asset deleted. A reservation is cancelled first, an assigned asset taken back. */
export const FREE_ASSET = {
  recordType: ASSET_RECORD_TYPE,
  field: "status",
  values: ASSET_STATUSES.filter((status) => status !== "RESERVED" && status !== "ASSIGNED"),
} as const satisfies Omit<PageActionShownWhen, "recordIdParam">;

/** The asset pages' actions, each run as the person who pressed the button. */
export function assetActions(records: Records, logger?: Logger) {
  return {
    "inventory.addAsset": {
      params: ADD_ASSET_PARAMS,
      run: async (ctx, tx, params) => {
        await requireEvery(ctx, ASSET, "create");
        const asset = await addAsset(tx, params);
        await records.trusted(tx).appendHistory(ctx, {
          recordType: ASSET_RECORD_TYPE,
          operation: "CREATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [{ recordId: asset.id, changes: [] }],
        });
        logger?.info({ assetId: asset.id }, "Asset added");
        return { id: asset.id, tag: asset.tag };
      },
    } satisfies PageActionRegistration<AddAssetParams>,
    "inventory.setAssetTag": {
      params: SET_TAG_PARAMS,
      run: async (ctx, tx, { assetId, tag }) => {
        if ((await ctx.recordScope(ASSET, "update")) !== "all") {
          const message = "Only someone who manages every asset can change a tag.";
          throw new ApplicationError("FORBIDDEN", message);
        }
        const asset = await lockedAsset(ctx, tx, assetId);
        if (!tag) {
          throw new ApplicationError("INVALID_INPUT", "Tag can't be empty.", [
            { field: "tag", code: "invalid", message: "Tag can't be empty." },
          ]);
        }
        if (asset.tag === tag) return;
        await savingTag(tag, () => assetRepository(tx).setTag(assetId, tag));
        await appendChange(records, ctx, tx, assetId, "tag", asset.tag, tag);
        logger?.info({ assetId }, "Asset tag set");
      },
    } satisfies PageActionRegistration<z.infer<typeof SET_TAG_PARAMS>>,
    "inventory.setAssetLocation": {
      params: SET_LOCATION_PARAMS,
      run: async (ctx, tx, { assetId, location }) => {
        const asset = await lockedAsset(ctx, tx, assetId);
        if (asset.status === "ASSIGNED") {
          const message = "This asset is handed out. Take it back to set its location.";
          throw new ApplicationError("CONFLICT", message, [
            { field: "location", code: "invalid", message },
          ]);
        }
        await records.saveField(ctx, tx, {
          recordType: ASSET_RECORD_TYPE,
          recordId: assetId,
          field: "location",
          value: location ?? null,
        });
        logger?.info({ assetId }, "Asset location set");
      },
    } satisfies PageActionRegistration<z.infer<typeof SET_LOCATION_PARAMS>>,
    "inventory.setAssetStatus": {
      params: SET_STATUS_PARAMS,
      shownWhen: { ...FREE_ASSET, recordIdParam: "assetId" },
      run: async (ctx, tx, { assetId, status }) => {
        const asset = await lockedAsset(ctx, tx, assetId);
        const refusal = statusChangeRefusal(asset.status, status);
        if (refusal) throw new ApplicationError("CONFLICT", refusal);
        await assetRepository(tx).setStatus(assetId, status);
        await appendChange(records, ctx, tx, assetId, "status", asset.status, status);
        logger?.info({ assetId, from: asset.status, to: status }, "Asset status set");
      },
    } satisfies PageActionRegistration<{ assetId: string; status: AssetStatus }>,
    "inventory.deleteAsset": {
      params: ASSET_ID_PARAMS,
      shownWhen: { ...FREE_ASSET, recordIdParam: "assetId" },
      run: async (ctx, tx, { assetId }) => {
        await requireEvery(ctx, ASSET, "delete");
        const [asset] = await assetRepository(tx).findByIds([assetId]);
        if (asset?.status === "ASSIGNED") {
          throw new ApplicationError(
            "CONFLICT",
            "This asset is handed out, so it can't be deleted. Take it back, then retire it.",
          );
        }
        if (asset?.status === "RESERVED") {
          throw new ApplicationError(
            "CONFLICT",
            "This asset is reserved, so it can't be deleted. Cancel the reservation first.",
          );
        }
        if (await assetRepository(tx).hasHoldings(assetId)) {
          throw new ApplicationError(
            "CONFLICT",
            "This asset has been handed out before, so it can't be deleted. Retire it instead.",
          );
        }
        await records.delete(ctx, tx, { recordType: ASSET_RECORD_TYPE, recordId: assetId });
        logger?.info({ assetId }, "Asset deleted");
      },
    } satisfies PageActionRegistration<{ assetId: string }>,
    "inventory.openAssetModel": openAssetModel(records, logger),
  };
}

/** Adds an in-stock asset, numbering a blank tag and refusing one another asset holds. */
export async function addAsset(tx: Tx, params: AssetDraft): Promise<Asset> {
  const [model] = await modelRepository(tx).findByIds([params.model]);
  if (!model)
    throw new ApplicationError("INVALID_INPUT", "Choose a model.", [
      { field: "model", code: "invalid" },
    ]);
  const tag = params.tag || (await nextFreeTag(tx));
  try {
    return await savingTag(tag, () =>
      assetRepository(tx).insert({
        tag,
        modelId: model.id,
        serialNumber: params.serialNumber || null,
        condition: params.condition ?? "GOOD",
        locationId: params.location ?? null,
        purchaseDate: params.purchaseDate ?? null,
        purchasePriceMinor: params.purchasePrice?.minor ?? null,
        purchasePriceCurrency: params.purchasePrice?.currency ?? null,
        warrantyUntil: params.warrantyUntil ?? null,
        notes: params.notes?.trim() || null,
      }),
    );
  } catch (error) {
    if (!isForeignKeyViolation(error)) throw error;
    throw new ApplicationError("INVALID_INPUT", "Choose a location from the list.", [
      { field: "location", code: "invalid" },
    ]);
  }
}

/** The asset, locked, once the caller may update every asset or reaches the person holding it. */
export async function lockedAsset(ctx: SecurityContext, tx: Tx, assetId: string): Promise<Asset> {
  const [asset] = await assetRepository(tx).lock([assetId]);
  await requireHolderInReach(ctx, asset?.holderId);
  if (!asset) throw new ApplicationError("NOT_FOUND", "There is no such asset.");
  return asset;
}

async function appendChange(
  records: Records,
  ctx: SecurityContext,
  tx: Tx,
  recordId: string,
  field: string,
  oldValue: string,
  newValue: string,
): Promise<void> {
  await records.trusted(tx).appendHistory(ctx, {
    recordType: ASSET_RECORD_TYPE,
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId, changes: [{ field, oldValue, newValue }] }],
  });
}
