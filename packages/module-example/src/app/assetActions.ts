import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import { isUniqueViolation } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { RecordCreate, Records } from "@getbroccoli/sdk/records";
import {
  isInRecordScope,
  type RecordAction,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { ASSET_NAME_INDEX, type Asset, assetRepository } from "../db";
import { ASSET } from "./assetRecordType";

const assetName = z.string().trim().min(1).max(100);

/** The page actions of the asset pages: add an asset, rename one and set its fields, each as the person who pressed the button. */
export function assetActions(records: Records) {
  return {
    "acme.example.addAsset": {
      params: z.strictObject({ name: assetName }),
      run: async (ctx, tx, { name }) => {
        await requireAssetRight(ctx, "create");
        const asset = await savingName(() => assetRepository(tx).insert(name));
        // A page that stays put after the call shows the message as a toast.
        return { name: asset.name, message: "Asset added" };
      },
    } satisfies PageActionRegistration<{ name: string }>,
    "acme.example.renameAsset": {
      params: z.strictObject({ assetId: z.uuid(), name: assetName }),
      run: async (ctx, tx, { assetId, name }) => {
        await requireAssetRight(ctx, "update");
        const [before] = await assetRepository(tx).findByIds([assetId]);
        const asset = await savingName(() => assetRepository(tx).rename(assetId, name));
        if (!before || !asset) throw new ApplicationError("NOT_FOUND", "There is no such asset.");
        // The history line also tells open pages, such as an item showing the asset's name, to read again.
        await records.trusted(tx).appendHistory(ctx, {
          recordType: "acme.example.Asset",
          operation: "UPDATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [
            {
              recordId: assetId,
              changes: [{ field: "name", oldValue: before.name, newValue: asset.name }],
            },
          ],
        });
        return { name: asset.name };
      },
    } satisfies PageActionRegistration<{ assetId: string; name: string }>,
    // Core checks the asset's update grant and each field, as built-in fields are checked.
    "acme.example.setAssetFields": {
      params: z.strictObject({
        assetId: z.uuid(),
        values: z.record(z.string(), z.unknown()),
      }),
      run: async (ctx, tx, { assetId, values }) => {
        await records.setFields(ctx, tx, "acme.example.Asset", assetId, values);
      },
    } satisfies PageActionRegistration<{ assetId: string; values: Record<string, unknown> }>,
  };
}

/** Creates an asset from its name, as an imported spreadsheet row does, like the Add asset action. */
export const createAssets: RecordCreate = {
  fields: ["name"],
  run: async (ctx, tx, values) => {
    await requireAssetRight(ctx, "create");
    const name = assetName.safeParse(values.name);
    if (!name.success) {
      throw new ApplicationError("INVALID_INPUT", "Name needs 1 to 100 characters.", [
        { field: "name", code: "invalid" },
      ]);
    }
    return (await savingName(() => assetRepository(tx).insert(name.data))).id;
  },
};

/** Assets are about nobody: only a scope holding "public", such as "all", reaches them. */
async function requireAssetRight(ctx: SecurityContext, action: RecordAction): Promise<void> {
  if (!isInRecordScope(await ctx.recordScope(ASSET, action), "public")) {
    throw new ApplicationError("FORBIDDEN", "You can't change assets.");
  }
}

async function savingName<Saved extends Asset | null>(save: () => Promise<Saved>): Promise<Saved> {
  try {
    return await save();
  } catch (error) {
    if (isUniqueViolation(error, ASSET_NAME_INDEX)) {
      throw new ApplicationError("CONFLICT", "An asset with this name already exists.");
    }
    throw error;
  }
}
