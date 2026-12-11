import { and, asc, desc, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";
import { user } from "../../auth";

import type {
  MigrationWitness,
  RunMigrations,
  SandboxBuild,
  SandboxEndReason,
  SandboxRunState,
  SandboxSlot,
} from "../domain";
import { sandboxRuns } from "./sandboxRunsTable";
import { sandboxes } from "./sandboxesTable";

export type StoredSandbox = typeof sandboxes.$inferSelect;
export type StoredSandboxRun = typeof sandboxRuns.$inferSelect;

/**
 * Sandboxes and their runs. Every change to a run is conditional on it not having ended, so a late
 * job, report or claim never brings an ended run back.
 */
export interface SandboxRepository {
  insert(sandbox: StoredSandbox): Promise<void>;
  insertRun(run: StoredSandboxRun): Promise<void>;
  find(sandboxId: string): Promise<StoredSandbox | null>;
  /** The person's preview: the one sandbox their agents start. */
  findPreview(userId: string): Promise<StoredSandbox | null>;
  /** Locks the sandbox row; every change to its database, role, `preparedAt` or live run takes it first. */
  lock(sandboxId: string): Promise<StoredSandbox | null>;
  /** Locks these sandbox rows in id order, the order every lock of two sandboxes takes. */
  lockInOrder(sandboxIds: readonly string[]): Promise<StoredSandbox[]>;
  /** Every sandbox, or only this person's agent-slot preview, newest use first; only `sandboxId` when given. */
  listSandboxes(filter: { createdBy?: string; sandboxId?: string }): Promise<StoredSandbox[]>;
  /** Each sandbox's live run, else its most recent one; sandboxes without runs are missing. */
  findCurrentRuns(sandboxIds: readonly string[]): Promise<StoredSandboxRun[]>;
  /** The name and email of each user who created a sandbox. */
  findCreators(userIds: readonly string[]): Promise<{ id: string; name: string; email: string }[]>;
  /** Sets the build and clears a ready mark of another digest; true when it cleared one. */
  setBuild(sandboxId: string, build: SandboxBuild, buildDigest: string): Promise<boolean>;
  setReady(
    sandboxId: string,
    ready: { digest: string; note: string | null; at: Date },
  ): Promise<void>;
  /** A new start's name and starting data, when a start reuses the sandbox. */
  setStart(sandboxId: string, start: Pick<StoredSandbox, "name" | "startingData">): Promise<void>;
  setStartingData(sandboxId: string, startingData: StoredSandbox["startingData"]): Promise<void>;
  clearPreparedAt(sandboxId: string): Promise<void>;
  /** Moves `lastUsedAt` to `now` unless it is later already; takes no lock. */
  touch(sandboxId: string, now: Date): Promise<void>;
  /** Deletes the sandbox and its runs. */
  deleteSandbox(sandboxId: string): Promise<void>;
  /** Live runs whose sandbox was last used before `cutoff`. */
  findIdleRuns(cutoff: Date): Promise<{ runId: string; sandboxId: string }[]>;
  /** Agent-slot sandboxes without a live run, last used before `cutoff`. */
  findUnusedAgentSandboxes(cutoff: Date): Promise<string[]>;
  findRun(runId: string): Promise<StoredSandboxRun | null>;
  /** The sandbox's run that has not ended, if any. */
  findLiveRun(sandboxId: string): Promise<StoredSandboxRun | null>;
  saveSecrets(sandboxId: string, secrets: string): Promise<void>;
  setPreparedAt(sandboxId: string, preparedAt: Date): Promise<void>;
  /** Called while holding the sandbox row lock. */
  setMigrationWitness(runId: string, witness: MigrationWitness | null): Promise<void>;
  /** Ends the run and clears its credential, unless it has ended; true when it ended now. */
  endRun(
    runId: string,
    reason: SandboxEndReason,
    endedAt: Date,
    migrations?: RunMigrations,
  ): Promise<boolean>;
  /** The slot's run that has not ended, if any. */
  findSlotRun(slot: SandboxSlot): Promise<StoredSandboxRun | null>;
  /** Moves a live run from one of `from` to `to`; true when it moved. */
  moveRun(
    runId: string,
    from: readonly SandboxRunState[],
    to: SandboxRunState,
    migrations?: RunMigrations,
    attestedReleaseIdentity?: string,
  ): Promise<boolean>;
  /** Gives the slot's live RELEASING or READY run a new credential hash; returns it with its sandbox. */
  claimRun(
    runId: string,
    credentialHash: string,
    options: { exact: boolean; witness?: MigrationWitness },
  ): Promise<{ run: StoredSandboxRun; sandbox: StoredSandbox } | null>;
  /** Gives a live PREPARING run that holds no credential yet one, for a package check. */
  claimPackageCheck(
    runId: string,
    credentialHash: string,
  ): Promise<{ run: StoredSandboxRun; sandbox: StoredSandbox } | null>;
  /** The live run holding this credential hash, with its sandbox. */
  findByCredential(
    credentialHash: string,
  ): Promise<{ run: StoredSandboxRun; sandbox: StoredSandbox } | null>;
}

export function sandboxRepository(db: Orm | Tx): SandboxRepository {
  const orm = () => ormOf(db);
  const withSandbox = async (run: StoredSandboxRun | undefined) => {
    if (!run) return null;
    const [sandbox] = await orm().select().from(sandboxes).where(eq(sandboxes.id, run.sandboxId));
    return { run, sandbox: sandbox! };
  };

  return {
    async insert(sandbox) {
      await orm().insert(sandboxes).values(sandbox);
    },
    async insertRun(run) {
      await orm().insert(sandboxRuns).values(run);
    },
    async lockInOrder(sandboxIds) {
      if (sandboxIds.length === 0) return [];
      return orm()
        .select()
        .from(sandboxes)
        .where(inArray(sandboxes.id, [...sandboxIds]))
        .orderBy(asc(sandboxes.id))
        .for("update");
    },
    async listSandboxes({ createdBy, sandboxId }) {
      return orm()
        .select()
        .from(sandboxes)
        .where(
          and(
            sandboxId === undefined ? undefined : eq(sandboxes.id, sandboxId),
            createdBy === undefined
              ? undefined
              : and(eq(sandboxes.slot, "AGENT"), eq(sandboxes.createdBy, createdBy)),
          ),
        )
        .orderBy(desc(sandboxes.lastUsedAt), asc(sandboxes.id));
    },
    async findCurrentRuns(sandboxIds) {
      if (sandboxIds.length === 0) return [];
      // A run's start time is taken before it waits for the lock, so a live run may be the older.
      return orm()
        .selectDistinctOn([sandboxRuns.sandboxId])
        .from(sandboxRuns)
        .where(inArray(sandboxRuns.sandboxId, [...sandboxIds]))
        .orderBy(
          sandboxRuns.sandboxId,
          sql`${sandboxRuns.endedAt} is null desc`,
          desc(sandboxRuns.startedAt),
          desc(sandboxRuns.id),
        );
    },
    async findCreators(userIds) {
      if (userIds.length === 0) return [];
      return orm()
        .select({ id: user.id, name: user.name, email: user.email })
        .from(user)
        .where(inArray(user.id, [...userIds]));
    },
    async setBuild(sandboxId, build, buildDigest) {
      await orm().update(sandboxes).set({ build, buildDigest }).where(eq(sandboxes.id, sandboxId));
      const cleared = await orm()
        .update(sandboxes)
        .set({ readyDigest: null, readyNote: null, readyAt: null })
        .where(and(eq(sandboxes.id, sandboxId), ne(sandboxes.readyDigest, buildDigest)))
        .returning({ id: sandboxes.id });
      return cleared.length > 0;
    },
    async setReady(sandboxId, { digest, note, at }) {
      await orm()
        .update(sandboxes)
        .set({ readyDigest: digest, readyNote: note, readyAt: at })
        .where(eq(sandboxes.id, sandboxId));
    },
    async setStart(sandboxId, { name, startingData }) {
      await orm().update(sandboxes).set({ name, startingData }).where(eq(sandboxes.id, sandboxId));
    },
    async setStartingData(sandboxId, startingData) {
      await orm().update(sandboxes).set({ startingData }).where(eq(sandboxes.id, sandboxId));
    },
    async clearPreparedAt(sandboxId) {
      await orm().update(sandboxes).set({ preparedAt: null }).where(eq(sandboxes.id, sandboxId));
    },
    async touch(sandboxId, now) {
      await orm()
        .update(sandboxes)
        .set({ lastUsedAt: sql`greatest(${sandboxes.lastUsedAt}, ${now})` })
        .where(eq(sandboxes.id, sandboxId));
    },
    async deleteSandbox(sandboxId) {
      await orm().delete(sandboxRuns).where(eq(sandboxRuns.sandboxId, sandboxId));
      await orm().delete(sandboxes).where(eq(sandboxes.id, sandboxId));
    },
    async findIdleRuns(cutoff) {
      return orm()
        .select({ runId: sandboxRuns.id, sandboxId: sandboxes.id })
        .from(sandboxRuns)
        .innerJoin(sandboxes, eq(sandboxes.id, sandboxRuns.sandboxId))
        .where(and(isNull(sandboxRuns.endedAt), lt(sandboxes.lastUsedAt, cutoff)));
    },
    async findUnusedAgentSandboxes(cutoff) {
      const rows = await orm()
        .select({ id: sandboxes.id })
        .from(sandboxes)
        .where(
          and(
            eq(sandboxes.slot, "AGENT"),
            lt(sandboxes.lastUsedAt, cutoff),
            sql`not exists (select 1 from ${sandboxRuns} where ${sandboxRuns.sandboxId} = ${sandboxes.id} and ${sandboxRuns.endedAt} is null)`,
          ),
        );
      return rows.map(({ id }) => id);
    },
    async find(sandboxId) {
      const [row] = await orm().select().from(sandboxes).where(eq(sandboxes.id, sandboxId));
      return row ?? null;
    },
    async findPreview(userId) {
      const [row] = await orm().select().from(sandboxes).where(eq(sandboxes.createdBy, userId));
      return row ?? null;
    },
    async lock(sandboxId) {
      const [row] = await orm()
        .select()
        .from(sandboxes)
        .where(eq(sandboxes.id, sandboxId))
        .for("update");
      return row ?? null;
    },
    async findRun(runId) {
      const [row] = await orm().select().from(sandboxRuns).where(eq(sandboxRuns.id, runId));
      return row ?? null;
    },
    async findLiveRun(sandboxId) {
      const [row] = await orm()
        .select()
        .from(sandboxRuns)
        .where(and(eq(sandboxRuns.sandboxId, sandboxId), isNull(sandboxRuns.endedAt)));
      return row ?? null;
    },
    async findSlotRun(slot) {
      const [row] = await orm()
        .select()
        .from(sandboxRuns)
        .where(and(eq(sandboxRuns.slot, slot), isNull(sandboxRuns.endedAt)));
      return row ?? null;
    },
    async saveSecrets(sandboxId, secrets) {
      await orm().update(sandboxes).set({ secrets }).where(eq(sandboxes.id, sandboxId));
    },
    async setPreparedAt(sandboxId, preparedAt) {
      await orm().update(sandboxes).set({ preparedAt }).where(eq(sandboxes.id, sandboxId));
    },
    async endRun(runId, reason, endedAt, migrations) {
      const ended = await orm()
        .update(sandboxRuns)
        .set({
          endedAt,
          endReason: reason,
          state: reason === "FAILED" ? "FAILED" : "ENDED",
          credentialHash: null,
          ...(migrations ? { migrations } : {}),
        })
        .where(and(eq(sandboxRuns.id, runId), isNull(sandboxRuns.endedAt)))
        .returning({ id: sandboxRuns.id });
      return ended.length > 0;
    },
    async moveRun(runId, from, to, migrations, attestedReleaseIdentity) {
      const moved = await orm()
        .update(sandboxRuns)
        .set({
          state: to,
          migrations,
          attestedReleaseIdentity,
          // A preparing run's only credential is a package check's, which ends with preparation.
          credentialHash: from.includes("PREPARING") ? null : undefined,
        })
        .where(
          and(
            eq(sandboxRuns.id, runId),
            isNull(sandboxRuns.endedAt),
            inArray(sandboxRuns.state, [...from]),
          ),
        )
        .returning({ id: sandboxRuns.id });
      return moved.length > 0;
    },
    async setMigrationWitness(runId, witness) {
      await orm()
        .update(sandboxRuns)
        .set({ migrationWitness: witness })
        .where(and(eq(sandboxRuns.id, runId), isNull(sandboxRuns.endedAt)));
    },
    async claimRun(runId, credentialHash, { exact, witness }) {
      const [run] = await orm()
        .update(sandboxRuns)
        .set({
          credentialHash,
          attestedReleaseIdentity: null,
          migrationWitness: witness,
          state: exact ? "RELEASING" : undefined,
          migrations: exact ? null : undefined,
        })
        .where(
          and(
            eq(sandboxRuns.id, runId),
            isNull(sandboxRuns.endedAt),
            inArray(sandboxRuns.state, ["RELEASING", "READY"]),
          ),
        )
        .returning();
      return withSandbox(run);
    },
    async claimPackageCheck(runId, credentialHash) {
      const [run] = await orm()
        .update(sandboxRuns)
        .set({ credentialHash })
        .where(
          and(
            eq(sandboxRuns.id, runId),
            isNull(sandboxRuns.endedAt),
            eq(sandboxRuns.state, "PREPARING"),
            isNull(sandboxRuns.credentialHash),
          ),
        )
        .returning();
      return withSandbox(run);
    },
    async findByCredential(credentialHash) {
      const [run] = await orm()
        .select()
        .from(sandboxRuns)
        .where(and(eq(sandboxRuns.credentialHash, credentialHash), isNull(sandboxRuns.endedAt)));
      return withSandbox(run);
    },
  };
}
