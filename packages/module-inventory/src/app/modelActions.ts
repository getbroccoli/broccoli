import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation, isUniqueViolation, type Orm, type Tx } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { RecordCreate, Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { MODEL_NAME_INDEX, modelRepository } from "../db";
import { CATEGORY } from "../domain";
import { requireEvery } from "./access";
import { inactiveCategories, inactiveCategory, refuseInactiveCategory } from "./activeCategory";
import { refuseTakenModelName, takenModelName } from "./modelNames";
import { MODEL, MODEL_RECORD_TYPE } from "./names";

export const ADD_MODEL_PARAMS = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, "Name can't be empty.")
    .max(200, "Name can have at most 200 characters."),
  manufacturer: z
    .string()
    .trim()
    .max(200, "Manufacturer can have at most 200 characters.")
    .nullish(),
  category: z.uuid("Choose a category."),
  supportContact: z
    .string()
    .trim()
    .max(500, "Support contact can have at most 500 characters.")
    .nullish(),
});
type AddModelParams = z.infer<typeof ADD_MODEL_PARAMS>;

/** A model an import row states; a blank category is filed under Other. */
const IMPORTED_MODEL = ADD_MODEL_PARAMS.extend({
  category: z.uuid().nullish(),
});

/** The model pages' actions, each run as the person who pressed the button. */
export function modelActions(records: Records, logger?: Logger) {
  return {
    "inventory.addModel": {
      params: ADD_MODEL_PARAMS,
      run: async (ctx, tx, params) => {
        const model = await insertModel(records, ctx, tx, params, logger);
        return { id: model.id };
      },
    } satisfies PageActionRegistration<AddModelParams>,
    "inventory.deleteModel": {
      params: z.strictObject({ modelId: z.uuid() }),
      run: async (ctx, tx, { modelId }) => {
        await requireEvery(ctx, MODEL, "delete");
        if (await modelRepository(tx).hasAssets(modelId)) {
          throw new ApplicationError(
            "CONFLICT",
            "This model has assets, so it can't be deleted. Move them to another model first.",
          );
        }
        await records.delete(ctx, tx, { recordType: MODEL_RECORD_TYPE, recordId: modelId });
        logger?.info({ modelId }, "Model deleted");
      },
    } satisfies PageActionRegistration<{ modelId: string }>,
  };
}

/** Creates a model from field values, as an imported spreadsheet row does. */
export function createModels(orm: Orm | Tx, records: Records, logger?: Logger): RecordCreate {
  return {
    fields: ["name", "manufacturer", "category", "supportContact"],
    check: (ctx, rows) => rowRefusals(orm, ctx, rows),
    run: async (ctx, tx, input) => {
      await requireEvery(ctx, MODEL, "create");
      const values = parsedModel(input);
      const model = await insertModel(
        records,
        ctx,
        tx,
        { ...values, category: values.category ?? CATEGORY.OTHER },
        logger,
      );
      return model.id;
    },
  };
}

/**
 * Why each row can't be added, before any is: its own values, an inactive category, or a name in
 * use or on an earlier row.
 */
async function rowRefusals(
  orm: Orm | Tx,
  ctx: SecurityContext,
  rows: readonly Readonly<Record<string, unknown>>[],
): Promise<(ApplicationError | null)[]> {
  await requireEvery(ctx, MODEL, "create");
  const checked = rows.map(checkedRow);
  const names = checked.flatMap((row) => (row instanceof ApplicationError ? [] : [row.name]));
  const taken = await modelRepository(orm).takenNames(names);
  const inactive = await inactiveCategories(orm);
  const seen = new Set<string>();
  return checked.map((row) => {
    if (row instanceof ApplicationError) return row;
    if (inactive.has(row.category ?? CATEGORY.OTHER)) return inactiveCategory();
    const key = row.name.toLowerCase();
    const takenName = taken.get(key);
    if (takenName !== undefined) return takenModelName(takenName);
    if (seen.has(key)) return nameRepeated(row.name);
    seen.add(key);
    return null;
  });
}

function checkedRow(row: Readonly<Record<string, unknown>>) {
  try {
    return parsedModel(row);
  } catch (error) {
    if (error instanceof ApplicationError) return error;
    throw error;
  }
}

function nameRepeated(name: string): ApplicationError {
  const message = `${name} is in this file twice.`;
  return new ApplicationError("INVALID_INPUT", message, [
    { field: "name", code: "invalid", message },
  ]);
}

async function insertModel(
  records: Records,
  ctx: SecurityContext,
  tx: Tx,
  { name, manufacturer, category, supportContact }: AddModelParams,
  logger?: Logger,
) {
  await requireEvery(ctx, MODEL, "create");
  await refuseInactiveCategory(tx, category);
  await refuseTakenModelName(tx, name);
  const model = await modelRepository(tx)
    .insert({
      name,
      manufacturer: manufacturer || null,
      categoryId: category,
      supportContact: supportContact || null,
    })
    .catch((error: unknown) => {
      if (isUniqueViolation(error, MODEL_NAME_INDEX)) throw takenModelName(name);
      if (!isForeignKeyViolation(error)) throw error;
      throw new ApplicationError("INVALID_INPUT", "Choose a category.", [
        { field: "category", code: "invalid" },
      ]);
    });
  await records.trusted(tx).appendHistory(ctx, {
    recordType: MODEL_RECORD_TYPE,
    operation: "CREATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: model.id, changes: [] }],
  });
  logger?.info({ modelId: model.id }, "Model added");
  return model;
}

function parsedModel(input: Readonly<Record<string, unknown>>) {
  const parsed = IMPORTED_MODEL.safeParse(input);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = String(issue?.path[0] ?? "");
  throw new ApplicationError("INVALID_INPUT", issue?.message ?? "This model is not valid.", [
    { field, code: "invalid", message: issue?.message },
  ]);
}
