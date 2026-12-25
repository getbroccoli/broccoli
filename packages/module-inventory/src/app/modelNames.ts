import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";

import { modelRepository } from "../db";

/**
 * Refuses a name another model has: an import finds an asset's model by its exact name, so two
 * alike could never be imported to. `modelId` is the model being renamed.
 */
export async function refuseTakenModelName(
  db: Orm | Tx,
  name: string,
  modelId?: string,
): Promise<void> {
  if ((await modelRepository(db).takenNames([name], modelId)).size > 0) throw takenModelName(name);
}

export function takenModelName(name: string): ApplicationError {
  const message = `There is already a model called ${name}.`;
  return new ApplicationError("CONFLICT", message, [{ field: "name", code: "taken", message }]);
}
