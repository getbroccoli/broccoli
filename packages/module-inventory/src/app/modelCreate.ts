import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { RecordCreate } from "@getbroccoli/sdk/records";

import { modelRepository } from "../db";
import { CATEGORY } from "../domain";
import { inactiveCategories, inactiveCategory } from "./activeCategory";

/** How a model is created: a blank category is filed under Other. */
export function modelCreate(orm: Orm): RecordCreate {
  return {
    fields: ["name", "manufacturer", "category", "supportContact"],
    check: (_ctx, rows, tx) => rowRefusals(tx ?? orm, rows),
    fill: (_ctx, _tx, { category }) => Promise.resolve({ category: category ?? CATEGORY.OTHER }),
  };
}

/** Why each row can't be added: an inactive category, or a name in use or on an earlier row. */
async function rowRefusals(
  db: Orm | Tx,
  rows: readonly Readonly<Record<string, unknown>>[],
): Promise<(ApplicationError | null)[]> {
  const names = rows.map(({ name }) => name as string | undefined);
  const taken = await modelRepository(db).takenNames(names.flatMap((name) => name ?? []));
  const inactive = await inactiveCategories(db);
  const seen = new Set<string>();
  return rows.map(({ category }, index) => {
    if (inactive.has((category as string | undefined) ?? CATEGORY.OTHER)) return inactiveCategory();
    const name = names[index];
    if (name === undefined) return null;
    const key = name.toLowerCase();
    const takenName = taken.get(key);
    if (takenName !== undefined) {
      return nameRefusal("CONFLICT", "taken", `There is already a model called ${takenName}.`);
    }
    if (seen.has(key)) {
      return nameRefusal("INVALID_INPUT", "invalid", `${name} is in this file twice.`);
    }
    seen.add(key);
    return null;
  });
}

function nameRefusal(code: "CONFLICT" | "INVALID_INPUT", fieldCode: string, message: string) {
  return new ApplicationError(code, message, [{ field: "name", code: fieldCode, message }]);
}
