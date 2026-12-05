import { and, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@broccoli/sdk/db";

import { user } from "../../auth";
import type { SandboxEndReason, SandboxRunState, SandboxSlot } from "../domain";
import { sandboxRuns } from "./sandboxRunsTable";
import { sandboxes } from "./sandboxesTable";

export type StoredSandbox = typeof sandboxes.$inferSelect;
export type StoredSandboxRun = typeof sandboxRuns.$inferSelect;

/** A sandbox with its creator's name and email and its latest run, for the owner's list. */
export interface ListedSandbox {
  sandbox: StoredSandbox;
  creatorName: string | null;
  creatorEmail: string | null;
  latestRun: StoredSandboxRun | null;
}

/**
 * Sandboxes and their runs. Every change to a run is conditional on it not having ended, so a late
 * job, report or claim never brings an ended run back.
 */
export interface SandboxRepository {
  insert(sandbox: StoredSandbox, run: StoredSandboxRun): Promise<void>;
  find(sandboxId: string): Promise<StoredSandbox | null>;
  /** Locks the sandbox row; every change to its database, role, `preparedAt` or live run takes it first. */
  lock(sandboxId: string): Promise<StoredSandbox | null>;
  findRun(runId: string): Promise<StoredSandboxRun | null>;
  /** The sandbox's run that has not ended, if any. */
  findLiveRun(sandboxId: string): Promise<StoredSandboxRun | null>;
  saveSecrets(sandboxId: string, secrets: string): Promise<void>;
  setPreparedAt(sandboxId: string, preparedAt: Date): Promise<void>;
  /** Ends the run and clears its credential, unless it has ended; true when it ended now. */
  endRun(runId: string, reason: SandboxEndReason, endedAt: Date): Promise<boolean>;
  /** The slot's run that has not ended, if any. */
  findSlotRun(slot: SandboxSlot): Promise<StoredSandboxRun | null>;
  /** Moves a live run from one of `from` to `to`; true when it moved. */
  moveRun(runId: string, from: readonly SandboxRunState[], to: SandboxRunState): Promise<boolean>;
  /** Gives the slot's live RELEASING or READY run a new credential hash; returns it with its sandbox. */
  claimRun(
    slot: SandboxSlot,
    credentialHash: string,
  ): Promise<{ run: StoredSandboxRun; sandbox: StoredSandbox } | null>;
  /** The slot's live run holding this credential hash, with its sandbox. */
  findByCredential(
    slot: SandboxSlot,
    credentialHash: string,
  ): Promise<{ run: StoredSandboxRun; sandbox: StoredSandbox } | null>;
  /** Every sandbox, most recently used first, in two queries whatever their number. */
  list(): Promise<ListedSandbox[]>;
  findListed(sandboxId: string): Promise<ListedSandbox | null>;
}

export function sandboxRepository(db: Orm | Tx): SandboxRepository {
  const orm = () => ormOf(db);
  const withSandbox = async (run: StoredSandboxRun | undefined) => {
    if (!run) return null;
    const [sandbox] = await orm().select().from(sandboxes).where(eq(sandboxes.id, run.sandboxId));
    return { run, sandbox: sandbox! };
  };

  return {
    async insert(sandbox, run) {
      await orm().insert(sandboxes).values(sandbox);
      await orm().insert(sandboxRuns).values(run);
    },
    async find(sandboxId) {
      const [row] = await orm().select().from(sandboxes).where(eq(sandboxes.id, sandboxId));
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
    async endRun(runId, reason, endedAt) {
      const ended = await orm()
        .update(sandboxRuns)
        .set({
          endedAt,
          endReason: reason,
          state: reason === "FAILED" ? "FAILED" : "ENDED",
          credentialHash: null,
        })
        .where(and(eq(sandboxRuns.id, runId), isNull(sandboxRuns.endedAt)))
        .returning({ id: sandboxRuns.id });
      return ended.length > 0;
    },
    async moveRun(runId, from, to) {
      const moved = await orm()
        .update(sandboxRuns)
        .set({ state: to })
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
    async claimRun(slot, credentialHash) {
      const [run] = await orm()
        .update(sandboxRuns)
        .set({ credentialHash })
        .where(
          and(
            eq(sandboxRuns.slot, slot),
            isNull(sandboxRuns.endedAt),
            inArray(sandboxRuns.state, ["RELEASING", "READY"]),
          ),
        )
        .returning();
      return withSandbox(run);
    },
    async findByCredential(slot, credentialHash) {
      const [run] = await orm()
        .select()
        .from(sandboxRuns)
        .where(
          and(
            eq(sandboxRuns.slot, slot),
            eq(sandboxRuns.credentialHash, credentialHash),
            isNull(sandboxRuns.endedAt),
          ),
        );
      return withSandbox(run);
    },
    list: () => listed(orm()),
    async findListed(sandboxId) {
      const [found] = await listed(orm(), eq(sandboxes.id, sandboxId));
      return found ?? null;
    },
  };
}

async function listed(orm: Orm, where?: SQL): Promise<ListedSandbox[]> {
  const rows = await orm
    .select({ sandbox: sandboxes, creatorName: user.name, creatorEmail: user.email })
    .from(sandboxes)
    .leftJoin(user, eq(user.id, sandboxes.createdBy))
    .where(where)
    .orderBy(desc(sandboxes.lastUsedAt), sandboxes.id);
  if (rows.length === 0) return [];
  const latestRuns = await orm
    .selectDistinctOn([sandboxRuns.sandboxId])
    .from(sandboxRuns)
    .where(
      inArray(
        sandboxRuns.sandboxId,
        rows.map(({ sandbox }) => sandbox.id),
      ),
    )
    .orderBy(sandboxRuns.sandboxId, desc(sandboxRuns.startedAt));
  const latestOf = new Map(latestRuns.map((run) => [run.sandboxId, run]));
  return rows.map((row) => ({ ...row, latestRun: latestOf.get(row.sandbox.id) ?? null }));
}
