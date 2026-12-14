import { eq, sql } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import type { ModuleOffRow } from "../domain";
import { moduleOff } from "./moduleOffTable";

const SWITCH_LOCK_KEY = "module_off";

/** The modules that are off, by module id. */
export interface ModuleOffRepository {
  /** Every off row, by module id. */
  readAll(): Promise<Map<string, ModuleOffRow>>;
  /** Holds every switch until the transaction ends, so two switches never both pass the needs check. */
  lockSwitches(): Promise<void>;
  /** Writes the module's row, replacing any it has. */
  save(row: Omit<ModuleOffRow, "offAt" | "notifiedAt">): Promise<void>;
  /** Removes the module's row; true when it had one. */
  delete(moduleId: string): Promise<boolean>;
}

export function moduleOffRepository(db: Orm | Tx): ModuleOffRepository {
  const orm = ormOf(db);
  return {
    async readAll() {
      const rows = await orm.select().from(moduleOff);
      return new Map(rows.map((row) => [row.moduleId, row]));
    },
    async lockSwitches() {
      await orm.execute(sql`select pg_advisory_xact_lock(hashtext(${SWITCH_LOCK_KEY}))`);
    },
    async save(row) {
      const values = { ...row, offAt: new Date(), notifiedAt: null };
      await orm
        .insert(moduleOff)
        .values(values)
        .onConflictDoUpdate({ target: moduleOff.moduleId, set: values });
    },
    async delete(moduleId) {
      const deleted = await orm
        .delete(moduleOff)
        .where(eq(moduleOff.moduleId, moduleId))
        .returning({ moduleId: moduleOff.moduleId });
      return deleted.length > 0;
    },
  };
}
