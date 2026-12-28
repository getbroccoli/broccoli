import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordCreate } from "@getbroccoli/sdk/records";
import { requireEmployee } from "@getbroccoli/sdk/security";

import { referenceTaken, takenReferences } from "./saveItem";

/**
 * A person adds an unshared item of their own, which their grants must let them create. An import
 * names its asset by name and may add the assets no name matches.
 */
export function itemCreate(orm: Orm): RecordCreate {
  return {
    fields: ["reference", "status", "date", "notes", "points", "cost", "asset", "coordinator"],
    createsMissing: { asset: [] },
    check: async (ctx, rows, tx) => {
      const references = rows.map(({ reference }) => (reference as string | undefined) ?? "");
      const taken = await takenReferences(ctx, tx ?? orm, references);
      return references.map((reference, index) =>
        taken.has(reference) || (reference && references.indexOf(reference) < index)
          ? referenceTaken()
          : null,
      );
    },
    fill: (ctx) =>
      Promise.resolve({
        assignee: requireEmployee(ctx, "You are not allowed to do this."),
        shared: "false",
      }),
  };
}
