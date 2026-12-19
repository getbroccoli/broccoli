import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { RecordCreate } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { ASSET_CONDITIONS, importedTag } from "../domain";
import { requireEvery } from "./access";
import { ADD_ASSET_PARAMS, addAsset } from "./assetActions";
import { handOut, type HoldingActionDependencies } from "./holdingActions";
import { ASSET, ASSET_RECORD_TYPE } from "./names";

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

type ImportDependencies = Pick<HoldingActionDependencies, "records" | "employees" | "logger">;

/**
 * Creates an asset from field values, as an imported spreadsheet row does. A blank tag takes the
 * next number. A row that names a holder is handed out, with no email: the sheet records holdings
 * that already exist.
 */
export function createAssets({ records, employees, logger }: ImportDependencies): RecordCreate {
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
    run: (ctx, tx, input) => importAsset({ records, employees, logger }, ctx, tx, input),
  };
}

async function importAsset(
  dependencies: ImportDependencies,
  ctx: SecurityContext,
  tx: Tx,
  input: Readonly<Record<string, unknown>>,
): Promise<string> {
  await requireEvery(ctx, ASSET, "create");
  const values = parsedAsset(input);
  if (values.holder && values.location) {
    throw refusal("location", "An asset with a holder has no location: leave one empty.");
  }
  if (!values.holder && values.holderSince) {
    throw refusal("holderSince", "Only an asset with a holder has this date.");
  }
  if (!values.holder && values.returnBy) {
    throw refusal("returnBy", "Only an asset with a holder has this date.");
  }
  const asset = await addAsset(tx, values);
  await dependencies.records.trusted(tx).appendHistory(ctx, {
    recordType: ASSET_RECORD_TYPE,
    operation: "CREATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: asset.id, changes: [] }],
  });
  dependencies.logger?.info({ assetId: asset.id }, "Asset added");
  if (values.holder) {
    await handImportedAsset(dependencies, ctx, tx, {
      assetId: asset.id,
      holder: values.holder,
      from: values.holderSince,
      returnBy: values.returnBy,
      conditionOut: values.condition ?? "GOOD",
    });
  }
  return asset.id;
}

/** Hands the new asset out. A refusal about From belongs to the sheet's Since column. */
async function handImportedAsset(
  { records, employees, logger }: ImportDependencies,
  ctx: SecurityContext,
  tx: Tx,
  params: {
    assetId: string;
    holder: string;
    from?: string | null;
    returnBy?: string | null;
    conditionOut: (typeof ASSET_CONDITIONS)[number];
  },
): Promise<void> {
  try {
    await handOut({ records, employees, logger }, ctx, tx, params);
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    const [fieldError] = error.fieldErrors;
    if (fieldError?.field !== "from") throw error;
    throw new ApplicationError(error.code, error.message, [
      { ...fieldError, field: "holderSince" },
    ]);
  }
}

function parsedAsset(input: Readonly<Record<string, unknown>>) {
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
