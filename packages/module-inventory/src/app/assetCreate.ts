import type { ApplicationError } from "@getbroccoli/sdk";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { RecordCreate } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { assetRepository } from "../db";
import { type AssetCondition, importedTag, isTellingSerialNumber } from "../domain";
import { readsEveryAsset } from "./access";
import { nextFreeTag, takenTag } from "./assetTag";
import { handOut, type HoldingActionDependencies } from "./handOut";
import { fieldRefusal, handOutRefusal } from "./holdingRules";
import { ASSET } from "./names";

/**
 * How an asset is created, for the New asset dialog, imports and agents. A blank tag takes the next
 * number. An asset that names a holder is handed out, with no email: it records a holding that
 * already exists.
 */
export function assetCreate(
  orm: Orm,
  dependencies: Pick<HoldingActionDependencies, "records" | "employees" | "logger">,
): RecordCreate {
  return {
    fields: [
      "model",
      "tag",
      "serialNumber",
      "condition",
      "holder",
      "holderSince",
      "returnBy",
      "location",
      "purchaseDate",
      "purchasePrice",
      "warrantyUntil",
      "notes",
    ],
    createsMissing: { model: ["manufacturer", "category"] },
    check: (ctx, rows, tx) => rowRefusals(tx ?? orm, ctx, rows.map(draftOf)),
    fill: async (_ctx, tx, values) => {
      const { model, tag: givenTag } = draftOf(values);
      const tag = givenTag ?? (await nextFreeTag(tx));
      const title = model ? await assetRepository(tx).titleFor(model, tag) : null;
      // Handing the asset out sets who holds it.
      return { tag, title, holder: null, holderSince: null, returnBy: null };
    },
    created: async (ctx, tx, { id, given }) => {
      const { holder, holderSince: from, returnBy, condition: conditionOut } = draftOf(given);
      if (!holder) return;
      const handOver = { holder, from, returnBy, conditionOut };
      await handOut(dependencies, ctx, tx, { assetId: id, ...handOver });
    },
  };
}

/** The values these rules read, in the forms core has checked; a tag is as it will be stored. */
interface AssetDraft {
  model?: string;
  tag?: string;
  serialNumber?: string;
  condition: AssetCondition;
  holder?: string;
  holderSince?: string;
  returnBy?: string;
  location?: string;
}

function draftOf(values: Readonly<Record<string, unknown>>): AssetDraft {
  const draft = values as unknown as AssetDraft;
  return draft.tag ? { ...draft, tag: importedTag(draft.tag) } : draft;
}

/**
 * Why each asset can't be added: a holder the caller may not hand it to, a tag in use or on an
 * earlier row, or a device that is here already. A model the import adds is not in its row.
 */
async function rowRefusals(
  db: Orm | Tx,
  ctx: SecurityContext,
  rows: readonly AssetDraft[],
): Promise<(ApplicationError | null)[]> {
  const taken = await assetRepository(db).takenTags(rows.flatMap(({ tag }) => tag ?? []));
  const added = await devicesAlreadyAdded(db, rows);
  const handsOut = (await ctx.recordScope(ASSET, "update")) === "all";
  const readsAll = await readsEveryAsset(ctx);
  const seenTags = new Set<string>();
  const seenDevices = new Set<string>();
  return rows.map((row) => {
    const refusal = holderRefusal(ctx, row, handsOut);
    if (refusal) return refusal;
    const { tag, serialNumber } = row;
    const tagKey = tag?.toLowerCase();
    if (tag && tagKey && taken.has(tagKey)) return takenTag(tag);
    const device = deviceKey(row);
    const existingTag = device && added.get(device);
    if (existingTag) {
      const message = readsAll
        ? `Serial number ${serialNumber} is already on asset ${existingTag}.`
        : `Another asset of this model has serial number ${serialNumber}.`;
      return fieldRefusal("serialNumber", message);
    }
    if (device && seenDevices.has(device)) {
      const message = `Serial number ${serialNumber} is in this file twice for this model.`;
      return fieldRefusal("serialNumber", message);
    }
    if (tagKey && seenTags.has(tagKey)) {
      return fieldRefusal("tag", `Tag ${tag} is in this file twice.`);
    }
    if (tagKey) seenTags.add(tagKey);
    if (device) seenDevices.add(device);
    return null;
  });
}

function holderRefusal(
  ctx: SecurityContext,
  { holder, holderSince, returnBy, location }: AssetDraft,
  handsOut: boolean,
): ApplicationError | null {
  if (!holder) {
    if (holderSince) {
      return fieldRefusal("holderSince", "Only an asset with a holder has a Since.");
    }
    return returnBy
      ? fieldRefusal("returnBy", "Only an asset with a holder has a Return by.")
      : null;
  }
  if (location) {
    const message = "An asset with a holder has no location: leave one empty.";
    return fieldRefusal("location", message);
  }
  if (holderSince && holderSince > todayInLondon()) {
    return fieldRefusal("holderSince", "Since can't be after today.");
  }
  const refusal = handOutRefusal(ctx, { holder, from: holderSince, returnBy });
  if (refusal) return refusal;
  return handsOut
    ? null
    : fieldRefusal("holder", "You can't hand out assets, so leave Holder empty.");
}

/**
 * The tags of the assets the rows describe a second time, by model and serial number: a sheet
 * without tags would add every one of them again.
 */
async function devicesAlreadyAdded(
  db: Orm | Tx,
  rows: readonly AssetDraft[],
): Promise<Map<string, string>> {
  const serialNumbers = rows.flatMap((row) => (deviceKey(row) ? row.serialNumber! : []));
  const assets = await assetRepository(db).findBySerialNumbers(serialNumbers);
  return new Map(
    assets.map(({ modelId, serialNumber, tag }) => [`${modelId} ${serialNumber}`, tag]),
  );
}

/** One device by its model and serial number; undefined when either can't tell it apart. */
function deviceKey({ model, serialNumber }: AssetDraft): string | undefined {
  if (!model || !serialNumber || !isTellingSerialNumber(serialNumber)) return undefined;
  return `${model} ${serialNumber}`;
}
