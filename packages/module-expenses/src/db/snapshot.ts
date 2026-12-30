import type { Orm } from "@getbroccoli/sdk/db";

/** Runs these reads on one snapshot, so a change that commits between them shows in all or none. */
export function inSnapshot<T>(orm: Orm, read: (db: Orm) => Promise<T>): Promise<T> {
  return orm.transaction(read, { isolationLevel: "repeatable read", accessMode: "read only" });
}
