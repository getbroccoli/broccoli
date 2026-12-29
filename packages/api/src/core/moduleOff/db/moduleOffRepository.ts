import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import type { ModuleOffRow } from "../domain";
import { moduleOff } from "./moduleOffTable";

const SWITCH_LOCK_KEY = "module_off";

/** The modules that are off, by module id. */
export interface ModuleOffRepository {
  /** Every off row, by module id. */
  readAll(): Promise<Map<string, ModuleOffRow>>;
  /** False before the core migration made the table: a start of the release that adds it. */
  exists(): Promise<boolean>;
  /** Holds every switch until the transaction ends, so two switches never both pass the needs check. */
  lockSwitches(): Promise<void>;
  /** Writes the module's row, replacing any it has. */
  save(row: Omit<ModuleOffRow, "offAt" | "notifiedAt">): Promise<void>;
  /** Removes the module's row; true when it had one. */
  delete(moduleId: string): Promise<boolean>;
  /** Removes these modules' rows. */
  deleteAll(moduleIds: readonly string[]): Promise<void>;
  /** Records that the owner was told the module stopped working. */
  markNotified(moduleId: string): Promise<void>;
}

export function moduleOffRepository(db: Orm | Tx): ModuleOffRepository {
  const orm = ormOf(db);
  return {
    async readAll() {
      const rows = await orm.select().from(moduleOff);
      return new Map(rows.map((row) => [row.moduleId, row]));
    },
    async exists() {
      const { rows } = await orm.execute(
        sql`select pg_catalog.to_regclass('public.module_off') is not null as found`,
      );
      return rows[0]?.found === true;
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
    async deleteAll(moduleIds) {
      if (moduleIds.length === 0) return;
      await orm.delete(moduleOff).where(inArray(moduleOff.moduleId, [...moduleIds]));
    },
    async markNotified(moduleId) {
      // shortcut: a row a start replaces while its email sends is marked too; starts write rows only at boot, add an off_at match if serving instances ever write them.
      await orm
        .update(moduleOff)
        .set({ notifiedAt: new Date() })
        .where(and(eq(moduleOff.moduleId, moduleId), isNull(moduleOff.notifiedAt)));
    },
  };
}
