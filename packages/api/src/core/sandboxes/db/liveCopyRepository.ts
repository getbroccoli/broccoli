import { eq } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { sandboxes } from "./sandboxesTable";
import { sandboxSettings } from "./sandboxSettingsTable";

export interface LiveCopyRepository {
  /** The sandboxes that hold a copy of live, running or not. */
  findCopyIds(): Promise<string[]>;
  /**
   * Whether previews start from a copy of live. Every change to a sandbox's starting data or
   * database reads it first, `share` or `update`, before the sandbox lock.
   */
  readLiveCopy(options: { lock: "share" | "update" | "none" }): Promise<boolean>;
  setLiveCopy(on: boolean): Promise<void>;
}

export function liveCopyRepository(db: Orm | Tx): LiveCopyRepository {
  const orm = () => ormOf(db);
  return {
    async findCopyIds() {
      const rows = await orm()
        .select({ id: sandboxes.id })
        .from(sandboxes)
        .where(eq(sandboxes.startingData, "FULL_SNAPSHOT"));
      return rows.map(({ id }) => id);
    },
    async readLiveCopy({ lock }) {
      const query = orm().select({ on: sandboxSettings.liveCopy }).from(sandboxSettings);
      const [row] = await (lock === "none" ? query : query.for(lock));
      return row?.on ?? false;
    },
    async setLiveCopy(on) {
      await orm()
        .insert(sandboxSettings)
        .values({ liveCopy: on })
        .onConflictDoUpdate({ target: sandboxSettings.id, set: { liveCopy: on } });
    },
  };
}
