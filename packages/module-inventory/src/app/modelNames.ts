import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";

import { modelRepository } from "../db";

/** Refuses a new model's name another model has in any case, showing it as that model has it. */
export async function refuseTakenModelName(db: Orm | Tx, name: string): Promise<void> {
  const [taken] = (await modelRepository(db).takenNames([name])).values();
  if (taken !== undefined) throw takenModelName(taken);
}

/** `name` is the name as the other model has it. */
export function takenModelName(name: string): ApplicationError {
  const message = `There is already a model called ${name}.`;
  return new ApplicationError("CONFLICT", message, [{ field: "name", code: "taken", message }]);
}
