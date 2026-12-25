import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";

import { modelRepository } from "../db";

/**
 * Refuses a name another model has in any case: an import finds an asset's model by its name, so
 * two alike could never be imported to. `modelId` is the model being renamed.
 */
export async function refuseTakenModelName(
  db: Orm | Tx,
  name: string,
  modelId?: string,
): Promise<void> {
  const [taken] = (await modelRepository(db).takenNames([name], modelId)).values();
  if (taken !== undefined) throw takenModelName(taken);
}

/** `name` is the name as the other model has it. */
export function takenModelName(name: string): ApplicationError {
  const message = `There is already a model called ${name}.`;
  return new ApplicationError("CONFLICT", message, [{ field: "name", code: "taken", message }]);
}
