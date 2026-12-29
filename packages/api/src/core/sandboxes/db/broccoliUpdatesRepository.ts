import { and, desc, eq, sql } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import type { UpdateBackupIdentity, UpdateBackupRow } from "../domain";
import { broccoliReleaseState } from "./broccoliReleaseStateTable";
import { broccoliUpdates, type BroccoliUpdate } from "./broccoliUpdatesTable";

/** Broccoli update attempts and the last release that served. */
export interface BroccoliUpdatesRepository {
  /** False before migration 0059 adds the update tables, on a first start of this release. */
  installed(): Promise<boolean>;
  /** The unserved update, if any. */
  started(): Promise<BroccoliUpdate | null>;
  find(id: string): Promise<BroccoliUpdate | null>;
  insertStarted(row: {
    id: string;
    fromRelease: string;
    toRelease: string;
    backupIdentity: UpdateBackupIdentity;
    startedAt: Date;
  }): Promise<BroccoliUpdate>;
  markServed(id: string, servedAt: Date): Promise<BroccoliUpdate | null>;
  lastServedRelease(): Promise<string | null>;
  saveLastServedRelease(release: string): Promise<void>;
  readBackupRows(): Promise<UpdateBackupRow[]>;
}

/** One snapshot of update rows that claim backups, for retention. */
export function readUpdateBackupRows(tx: Tx): Promise<UpdateBackupRow[]> {
  return broccoliUpdatesRepository(tx).readBackupRows();
}

export function broccoliUpdatesRepository(db: Orm | Tx): BroccoliUpdatesRepository {
  const orm = () => ormOf(db);
  return {
    async installed() {
      const { rows } = await orm().execute<{ found: boolean }>(sql`
        select pg_catalog.to_regclass('public.broccoli_updates') is not null
          and pg_catalog.to_regclass('public.broccoli_release_state') is not null as found`);
      return rows[0]?.found === true;
    },
    async started() {
      const [row] = await orm()
        .select()
        .from(broccoliUpdates)
        .where(eq(broccoliUpdates.status, "UPDATE_STARTED"))
        .orderBy(desc(broccoliUpdates.startedAt))
        .limit(1);
      return row ?? null;
    },
    async find(id) {
      const [row] = await orm().select().from(broccoliUpdates).where(eq(broccoliUpdates.id, id));
      return row ?? null;
    },
    async insertStarted(row) {
      const [inserted] = await orm()
        .insert(broccoliUpdates)
        .values({ ...row, status: "UPDATE_STARTED", servedAt: null, rolledBackAt: null })
        .returning();
      return inserted!;
    },
    async markServed(id, servedAt) {
      const [row] = await orm()
        .update(broccoliUpdates)
        .set({ status: "UPDATE_SERVED", servedAt })
        .where(and(eq(broccoliUpdates.id, id), eq(broccoliUpdates.status, "UPDATE_STARTED")))
        .returning();
      return row ?? null;
    },
    async lastServedRelease() {
      const [row] = await orm()
        .select({ lastServedRelease: broccoliReleaseState.lastServedRelease })
        .from(broccoliReleaseState);
      return row?.lastServedRelease ?? null;
    },
    async saveLastServedRelease(release) {
      await orm()
        .insert(broccoliReleaseState)
        .values({ id: true, lastServedRelease: release })
        .onConflictDoUpdate({
          target: broccoliReleaseState.id,
          set: { lastServedRelease: release },
        });
    },
    async readBackupRows() {
      return orm()
        .select({
          id: broccoliUpdates.id,
          fromRelease: broccoliUpdates.fromRelease,
          toRelease: broccoliUpdates.toRelease,
          backupIdentity: broccoliUpdates.backupIdentity,
          status: broccoliUpdates.status,
          startedAt: broccoliUpdates.startedAt,
        })
        .from(broccoliUpdates);
    },
  };
}
