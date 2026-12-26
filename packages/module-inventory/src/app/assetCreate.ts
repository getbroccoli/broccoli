import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { RecordCreate } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type Asset, assetRepository } from "../db";
import { ASSET_CONDITIONS, importedTag, isTellingSerialNumber } from "../domain";
import { requireEvery } from "./access";
import { ADD_ASSET_PARAMS, addAsset } from "./assetActions";
import { takenTag } from "./assetTag";
import { handOut, type HoldingActionDependencies } from "./handOut";
import { requireHandOut, requireNotLater } from "./holdingRules";
import { ASSET, ASSET_RECORD_TYPE } from "./names";

/** Stands for the model an import row adds, whose id is known only once it is created. */
const NEW_MODEL = "00000000-0000-0000-0000-000000000000";

/** An imported asset. A tag of up to four digits is padded; a blank one waits for the counter. */
const IMPORTED_ASSET = ADD_ASSET_PARAMS.extend({
  tag: z
    .string()
    .trim()
    .max(40, "Tag can have at most 40 characters.")
    .nullish()
    .transform((tag) => (tag ? importedTag(tag) : null)),
  condition: z.enum(ASSET_CONDITIONS).nullish(),
  holder: z.uuid().toLowerCase().nullish(),
  holderSince: z.iso.date().nullish(),
  returnBy: z.iso.date().nullish(),
  warrantyUntil: z.iso.date().nullish(),
  notes: z.string().nullish(),
});

type ImportedAsset = z.infer<typeof IMPORTED_ASSET>;

type ImportDependencies = Pick<HoldingActionDependencies, "records" | "employees" | "logger">;

/**
 * Creates an asset from field values, as an imported spreadsheet row does. A blank tag takes the
 * next number. A row that names a holder is handed out, with no email: the sheet records holdings
 * that already exist.
 */
export function createAssets(
  orm: Orm | Tx,
  { records, employees, logger }: ImportDependencies,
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
    check: (ctx, rows) => rowRefusals(orm, ctx, rows),
    run: (ctx, tx, input) => importAsset({ records, employees, logger }, ctx, tx, input),
  };
}

/**
 * Why each row can't be added, before any is: its own values, a holder the importer may not hand
 * it to, a tag in use or on an earlier row, or an asset that is here already.
 */
async function rowRefusals(
  orm: Orm | Tx,
  ctx: SecurityContext,
  rows: readonly Readonly<Record<string, unknown>>[],
): Promise<(ApplicationError | null)[]> {
  await requireEvery(ctx, ASSET, "create");
  // A model the import adds has no id yet, and what it names was matched before.
  const checked = rows.map((row) => checkedRow(ctx, { ...row, model: row.model ?? NEW_MODEL }));
  const tags = checked.flatMap((row) => (row instanceof ApplicationError ? [] : (row.tag ?? [])));
  const taken = await assetRepository(orm).takenTags(tags);
  const added = await assetsAlreadyAdded(orm, checked);
  const handsOut = (await ctx.recordScope(ASSET, "update")) === "all";
  const seen = new Set<string>();
  return checked.map((row) => {
    if (row instanceof ApplicationError) return row;
    if (row.holder && !handsOut) {
      return refusal("holder", "You can't hand out assets, so leave Holder empty.");
    }
    const tagKey = row.tag?.toLowerCase();
    if (row.tag && tagKey && taken.has(tagKey)) return takenTag(row.tag);
    const existing = added.get(deviceKey(row.model, row.serialNumber));
    if (existing) {
      return refusal(
        "serialNumber",
        `Serial number ${row.serialNumber} is already on asset ${existing.tag}.`,
      );
    }
    if (!tagKey) return null;
    if (seen.has(tagKey)) return refusal("tag", `Tag ${row.tag} is in this file twice.`);
    seen.add(tagKey);
    return null;
  });
}

/**
 * The assets the rows describe a second time, by model and serial number: a sheet without tags
 * would add every one of them again.
 */
async function assetsAlreadyAdded(
  orm: Orm | Tx,
  rows: readonly (ImportedAsset | ApplicationError)[],
): Promise<Map<string, Asset>> {
  const serialNumbers = rows.flatMap((row) =>
    !(row instanceof ApplicationError) &&
    row.serialNumber &&
    isTellingSerialNumber(row.serialNumber)
      ? [row.serialNumber]
      : [],
  );
  const assets = await assetRepository(orm).findBySerialNumbers(serialNumbers);
  return new Map(assets.map((asset) => [deviceKey(asset.modelId, asset.serialNumber), asset]));
}

function deviceKey(modelId: string, serialNumber: string | null | undefined): string {
  return `${modelId} ${serialNumber}`;
}

function checkedRow(
  ctx: SecurityContext,
  row: Readonly<Record<string, unknown>>,
): ImportedAsset | ApplicationError {
  try {
    return checkedAsset(ctx, row);
  } catch (error) {
    if (error instanceof ApplicationError) return error;
    throw error;
  }
}

async function importAsset(
  { records, employees, logger }: ImportDependencies,
  ctx: SecurityContext,
  tx: Tx,
  input: Readonly<Record<string, unknown>>,
): Promise<string> {
  await requireEvery(ctx, ASSET, "create");
  const values = checkedAsset(ctx, input);
  const asset = await addAsset(tx, values);
  await records.trusted(tx).appendHistory(ctx, {
    recordType: ASSET_RECORD_TYPE,
    operation: "CREATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: asset.id, changes: [] }],
  });
  logger?.info({ assetId: asset.id }, "Asset added");
  if (values.holder) {
    await handOut({ records, employees, logger }, ctx, tx, {
      assetId: asset.id,
      holder: values.holder,
      from: values.holderSince,
      returnBy: values.returnBy,
      conditionOut: values.condition ?? "GOOD",
    });
  }
  return asset.id;
}

/** The row's values, refusing what no asset can be added or handed out with. */
function checkedAsset(
  ctx: SecurityContext,
  input: Readonly<Record<string, unknown>>,
): ImportedAsset {
  const values = parsedAsset(input);
  if (values.holder && values.location) {
    throw refusal("location", "An asset with a holder has no location: leave one empty.");
  }
  if (!values.holder && values.holderSince) {
    throw refusal("holderSince", "Only an asset with a holder has a Since.");
  }
  if (!values.holder && values.returnBy) {
    throw refusal("returnBy", "Only an asset with a holder has a Return by.");
  }
  const { holder, holderSince: from, returnBy } = values;
  if (holder) {
    try {
      if (from) requireNotLater(from, "from");
      requireHandOut(ctx, { holder, from, returnBy });
    } catch (error) {
      throw onSheetColumn(error);
    }
  }
  return values;
}

/** A refusal about From, on the sheet's Since column; any other error as it is. */
function onSheetColumn(error: unknown): unknown {
  if (!(error instanceof ApplicationError)) return error;
  if (error.fieldErrors[0]?.field !== "from") return error;
  return refusal("holderSince", "Since can't be after today.");
}

function parsedAsset(input: Readonly<Record<string, unknown>>): ImportedAsset {
  const parsed = IMPORTED_ASSET.safeParse(input);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = String(issue?.path[0] ?? "");
  throw new ApplicationError("INVALID_INPUT", issue?.message ?? "This asset is not valid.", [
    { field, code: "invalid", message: issue?.message },
  ]);
}

function refusal(field: string, message: string): ApplicationError {
  return new ApplicationError("INVALID_INPUT", message, [{ field, code: "invalid", message }]);
}
