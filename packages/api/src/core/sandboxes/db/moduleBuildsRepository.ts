import { and, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import type { ReleaseBackupRow, ReleaseRevert } from "../domain";
import { moduleBuilds, type ModuleBuild } from "./moduleBuildsTable";

/** Stored approvals and their durable release state. */
export interface ModuleBuildsRepository {
  approvalForRun(runId: string): Promise<ModuleBuild | null>;
  findApproval(id: string): Promise<ModuleBuild | null>;
  /** The release attempt with this release ID, which owners see as its operation ID. */
  findRelease(releaseId: string): Promise<ModuleBuild | null>;
  approve(approval: typeof moduleBuilds.$inferInsert): Promise<ModuleBuild>;
  approvals(limit: number, after?: Pick<ModuleBuild, "approvedAt" | "id">): Promise<ModuleBuild[]>;
  latestActivation(): Promise<ModuleBuild | null>;
  pendingRelease(): Promise<ModuleBuild | null>;
  /** A confirmed release whose revert was requested and has neither been refused nor reverted. */
  pendingRevert(): Promise<ModuleBuild | null>;
  latestReleaseAttempt(): Promise<ModuleBuild | null>;
}

interface TransactionalModuleBuildsRepository extends ModuleBuildsRepository {
  /** Call before any read in a fresh transaction. Waiters then read the latest committed release state. */
  lockReleases(): Promise<void>;
  /** Requires this transaction's release lock. Null expects no attempt; an ID expects exactly that refusal. */
  requestRelease(
    id: string,
    refusedReleaseId: string | null,
    request: ReleaseRequest,
  ): Promise<ModuleBuild | null>;
  /** Requires this transaction's release lock; replaces no pending request. */
  requestRevert(id: string, revert: ReleaseRevert): Promise<ModuleBuild | null>;
  /** Requires this transaction's release lock; records the refusal on the still-pending revert only. */
  refuseRevert(id: string, revert: ReleaseRevert): Promise<ModuleBuild | null>;
}

type ReleaseRequest = {
  releaseId: string;
  releaseRequestedBy: string;
  releaseRequestedAt: Date;
};

export function moduleBuildsRepository(db: Tx): TransactionalModuleBuildsRepository;
export function moduleBuildsRepository(db: Orm | Tx): ModuleBuildsRepository;
export function moduleBuildsRepository(db: Orm | Tx): TransactionalModuleBuildsRepository {
  const orm = ormOf(db);
  const select = () => orm.select().from(moduleBuilds);
  return {
    async approvalForRun(runId: string) {
      const [row] = await select().where(eq(moduleBuilds.testedInRun, runId));
      return row ?? null;
    },
    async findApproval(id) {
      const [row] = await select().where(eq(moduleBuilds.id, id));
      return row ?? null;
    },
    async findRelease(releaseId) {
      const [row] = await select().where(eq(moduleBuilds.releaseId, releaseId));
      return row ?? null;
    },
    async approve(approval: typeof moduleBuilds.$inferInsert) {
      const [row] = await orm.insert(moduleBuilds).values(approval).returning();
      return row!;
    },
    async approvals(limit: number, after?: Pick<ModuleBuild, "approvedAt" | "id">) {
      return select()
        .where(
          after &&
            or(
              lt(moduleBuilds.approvedAt, after.approvedAt),
              and(eq(moduleBuilds.approvedAt, after.approvedAt), lt(moduleBuilds.id, after.id)),
            ),
        )
        .orderBy(desc(moduleBuilds.approvedAt), desc(moduleBuilds.id))
        .limit(limit);
    },
    async lockReleases() {
      await orm.execute(sql`set transaction isolation level read committed`);
      await orm.execute(
        sql`select pg_advisory_xact_lock(${RELEASE_LOCK_NAMESPACE}::int, ${RELEASE_LOCK_KEY}::int)`,
      );
    },
    async latestActivation() {
      const [row] = await select()
        .where(
          or(
            isNotNull(moduleBuilds.activationOrder),
            // A failure put back has no order; any other unordered phase here is contradictory.
            inArray(moduleBuilds.phase, ["RELEASE_ACTIVATED", "RELEASED"]),
          ),
        )
        .orderBy(desc(moduleBuilds.activationOrder))
        .limit(1);
      return row ?? null;
    },
    async pendingRelease() {
      const [row] = await select().where(
        inArray(moduleBuilds.phase, ["RELEASE_REQUESTED", "RELEASE_ACTIVATED"]),
      );
      return row ?? null;
    },
    async pendingRevert() {
      const [row] = await select().where(
        and(
          eq(moduleBuilds.phase, "RELEASED"),
          isNotNull(moduleBuilds.revert),
          sql`${moduleBuilds.revert}->>'refusal' is null`,
          sql`${moduleBuilds.revert}->>'revertedAt' is null`,
        ),
      );
      return row ?? null;
    },
    async latestReleaseAttempt() {
      const [row] = await select()
        .where(
          and(
            isNotNull(moduleBuilds.releaseId),
            isNotNull(moduleBuilds.phase),
            isNotNull(moduleBuilds.releaseRequestedAt),
          ),
        )
        .orderBy(desc(moduleBuilds.releaseRequestedAt), desc(moduleBuilds.id))
        .limit(1);
      return row ?? null;
    },
    async requestRelease(
      id,
      refusedReleaseId,
      { releaseId, releaseRequestedBy, releaseRequestedAt },
    ) {
      const from =
        refusedReleaseId === null
          ? and(isNull(moduleBuilds.phase), isNull(moduleBuilds.releaseId))
          : and(
              eq(moduleBuilds.phase, "RELEASE_REFUSED"),
              eq(moduleBuilds.releaseId, refusedReleaseId),
            );
      const [row] = await orm
        .update(moduleBuilds)
        .set({
          releaseId,
          releaseRequestedBy,
          releaseRequestedAt,
          phase: "RELEASE_REQUESTED",
          failure: null,
        })
        .where(
          and(
            eq(moduleBuilds.id, id),
            from,
            isNull(moduleBuilds.activationOrder),
            isNull(moduleBuilds.releasedAt),
          ),
        )
        .returning();
      return row ?? null;
    },
    async requestRevert(id, revert) {
      const [row] = await orm
        .update(moduleBuilds)
        .set({ revert })
        .where(
          and(
            eq(moduleBuilds.id, id),
            eq(moduleBuilds.phase, "RELEASED"),
            isNotNull(moduleBuilds.activationOrder),
            or(isNull(moduleBuilds.revert), sql`${moduleBuilds.revert}->>'refusal' is not null`),
          ),
        )
        .returning();
      return row ?? null;
    },
    async refuseRevert(id, revert) {
      const [row] = await orm
        .update(moduleBuilds)
        .set({ revert })
        .where(
          and(
            eq(moduleBuilds.id, id),
            eq(moduleBuilds.phase, "RELEASED"),
            isNotNull(moduleBuilds.revert),
            sql`${moduleBuilds.revert}->>'requestedAt' = ${revert.requestedAt}`,
            sql`${moduleBuilds.revert}->>'refusal' is null`,
            sql`${moduleBuilds.revert}->>'revertedAt' is null`,
          ),
        )
        .returning();
      return row ?? null;
    },
  };
}

/** Reads activation, attempt and requested approval pages from one snapshot. */
export async function readReleaseOverview<T>(
  orm: Orm,
  { includeAttempt, readPages }: { includeAttempt: boolean; readPages: (db: Orm) => Promise<T> },
) {
  return orm.transaction(
    async (db) => {
      const builds = moduleBuildsRepository(db);
      const latest = await builds.latestActivation();
      const pending = includeAttempt ? await builds.pendingRelease() : null;
      const attempt = includeAttempt ? (pending ?? (await builds.latestReleaseAttempt())) : null;
      return { latest, pending, attempt, pages: await readPages(db) };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

const backupColumns = {
  id: moduleBuilds.id,
  releaseId: moduleBuilds.releaseId,
  buildDigest: moduleBuilds.buildDigest,
  baseReleasedBuildId: moduleBuilds.baseReleasedBuildId,
  baseBuildDigest: moduleBuilds.baseBuildDigest,
  phase: moduleBuilds.phase,
  failure: moduleBuilds.failure,
  releasedAt: moduleBuilds.releasedAt,
  activationOrder: moduleBuilds.activationOrder,
  revert: moduleBuilds.revert,
};

/** One snapshot of release state, including contradictory rows that must stop pruning. */
export function readReleaseBackupRows(tx: Tx): Promise<ReleaseBackupRow[]> {
  return ormOf(tx)
    .select(backupColumns)
    .from(moduleBuilds)
    .where(
      or(
        isNotNull(moduleBuilds.phase),
        isNotNull(moduleBuilds.releaseId),
        isNotNull(moduleBuilds.activationOrder),
        isNotNull(moduleBuilds.releasedAt),
        isNotNull(moduleBuilds.failure),
      ),
    );
}

// "BRO", "REL": separate from the session-level writer and the core migration locks.
const RELEASE_LOCK_NAMESPACE = 0x42524f;
const RELEASE_LOCK_KEY = 0x52454c;
