import { eq, inArray } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@broccoli/sdk/db";

import { moduleOptions } from "./moduleOptionsTable";

/** The values people changed for each module, by module id. */
export interface ModuleOptionsRepository {
  /** The module's stored values, held until the transaction ends so a change waits for it. */
  readForShare(moduleId: string): Promise<Record<string, unknown>>;
  /** The module's stored values, locked for a change. */
  readForUpdate(moduleId: string): Promise<Record<string, unknown>>;
  /** The stored values of these modules; a module without a row is left out. */
  findByModules(moduleIds: readonly string[]): Promise<Map<string, Record<string, unknown>>>;
  /** Replaces the module's stored values. */
  save(moduleId: string, values: Readonly<Record<string, unknown>>): Promise<void>;
  /** Gives each of these modules an empty row unless it has one. */
  insertMissing(moduleIds: readonly string[]): Promise<void>;
}

export function moduleOptionsRepository(db: Orm | Tx): ModuleOptionsRepository {
  const orm = ormOf(db);
  const readLocked = async (moduleId: string, strength: "share" | "update") => {
    const [row] = await orm
      .select({ values: moduleOptions.values })
      .from(moduleOptions)
      .where(eq(moduleOptions.moduleId, moduleId))
      .for(strength);
    // Startup gives every declaring module its row; none means it has not started yet.
    if (!row) throw new Error(`Module ${moduleId} has no options row`);
    return row.values;
  };
  return {
    readForShare: (moduleId) => readLocked(moduleId, "share"),
    readForUpdate: (moduleId) => readLocked(moduleId, "update"),
    findByModules: async (moduleIds) => {
      if (moduleIds.length === 0) return new Map();
      const rows = await orm
        .select()
        .from(moduleOptions)
        .where(inArray(moduleOptions.moduleId, [...moduleIds]));
      return new Map(rows.map((row) => [row.moduleId, row.values]));
    },
    save: async (moduleId, values) => {
      await orm.update(moduleOptions).set({ values }).where(eq(moduleOptions.moduleId, moduleId));
    },
    insertMissing: async (moduleIds) => {
      if (moduleIds.length === 0) return;
      await orm
        .insert(moduleOptions)
        .values(moduleIds.map((moduleId) => ({ moduleId })))
        .onConflictDoNothing();
    },
  };
}
