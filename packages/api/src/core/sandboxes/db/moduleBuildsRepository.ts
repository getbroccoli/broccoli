import {
  and,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import type { ReleaseBackupRow, ReleaseRevert } from "../domain";
import { moduleBuilds, type ModuleBuild } from "./moduleBuildsTable";
import { sandboxRuns } from "./sandboxRunsTable";

// Startup reads release state before migration 0056 adds the note.
const buildColumns = getTableColumns(moduleBuilds);
const startupColumns = Object.fromEntries(
  Object.entries(buildColumns).filter(([name]) => name !== "note"),
) as Omit<typeof buildColumns, "note">;
const releaseInProgress = inArray(moduleBuilds.phase, ["RELEASE_REQUESTED", "RELEASE_ACTIVATED"]);
const wasActivated = or(
  isNotNull(moduleBuilds.activationOrder),
  // A failure put back has no order; any other unordered phase here is contradictory.
  inArray(moduleBuilds.phase, ["RELEASE_ACTIVATED", "RELEASED"]),
);

/** The build live runs: the last one activated. */
// The full columns first: they would match the startup overload too.
function latestActivated(db: Orm, columns: typeof buildColumns): Promise<ModuleBuild | null>;
function latestActivated(
  db: Orm,
  columns: typeof startupColumns,
): Promise<Omit<ModuleBuild, "note"> | null>;
async function latestActivated(db: Orm, columns: typeof startupColumns) {
  const [row] = await db
    .select(columns)
    .from(moduleBuilds)
    .where(wasActivated)
    .orderBy(desc(moduleBuilds.activationOrder))
    .limit(1);
  return row ?? null;
}

/** Stored publish attempts and their durable release state. */
export interface ModuleBuildsRepository {
  findApproval(id: string): Promise<ModuleBuild | null>;
  /** The release attempt with this release ID, which owners see as its operation ID. */
  findRelease(releaseId: string): Promise<ModuleBuild | null>;
  /** Stores one pending attempt; the one-release-in-progress index refuses a second. */
  insertPublishAttempt(
    attempt: Omit<typeof moduleBuilds.$inferInsert, "phase">,
  ): Promise<ModuleBuild>;
  approvals(limit: number, after?: Pick<ModuleBuild, "approvedAt" | "id">): Promise<ModuleBuild[]>;
  /** Each sandbox's newest attempt, from any of its runs; sandboxes without one are missing. */
  latestForSandboxes(
    sandboxIds: readonly string[],
  ): Promise<{ sandboxId: string; attempt: ModuleBuild }[]>;
  latestActivation(): Promise<Omit<ModuleBuild, "note"> | null>;
  pendingRelease(): Promise<Omit<ModuleBuild, "note"> | null>;
  pendingPublishAttempt(): Promise<ModuleBuild | null>;
  /** A confirmed release whose revert was requested and has neither been refused nor reverted. */
  pendingRevert(): Promise<ModuleBuild | null>;
  latestReleaseAttempt(): Promise<ModuleBuild | null>;
}

interface TransactionalModuleBuildsRepository extends ModuleBuildsRepository {
  findStartupBuild(id: string): Promise<Omit<ModuleBuild, "note"> | null>;
  /** Call before any read in a fresh transaction. Waiters then read the latest committed release state. */
  lockReleases(): Promise<void>;
  /** Requires this transaction's release lock; replaces no pending request. */
  requestRevert(id: string, revert: ReleaseRevert): Promise<ModuleBuild | null>;
  /** Requires this transaction's release lock; records the refusal on the still-pending revert only. */
  refuseRevert(id: string, revert: ReleaseRevert): Promise<Pick<ModuleBuild, "id"> | null>;
}

export function moduleBuildsRepository(db: Tx): TransactionalModuleBuildsRepository;
export function moduleBuildsRepository(db: Orm | Tx): ModuleBuildsRepository;
export function moduleBuildsRepository(db: Orm | Tx): TransactionalModuleBuildsRepository {
  const orm = ormOf(db);
  const select = () => orm.select().from(moduleBuilds);
  return {
    async findApproval(id) {
      const [row] = await select().where(eq(moduleBuilds.id, id));
      return row ?? null;
    },
    async findStartupBuild(id) {
      const [row] = await orm
        .select(startupColumns)
        .from(moduleBuilds)
        .where(eq(moduleBuilds.id, id));
      return row ?? null;
    },
    async findRelease(releaseId) {
      const [row] = await select().where(eq(moduleBuilds.releaseId, releaseId));
      return row ?? null;
    },
    async insertPublishAttempt(attempt) {
      const [row] = await orm
        .insert(moduleBuilds)
        .values({ ...attempt, phase: "RELEASE_REQUESTED" })
        .returning();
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
    async latestForSandboxes(sandboxIds) {
      if (sandboxIds.length === 0) return [];
      return orm
        .selectDistinctOn([sandboxRuns.sandboxId], {
          sandboxId: sandboxRuns.sandboxId,
          attempt: moduleBuilds,
        })
        .from(moduleBuilds)
        .innerJoin(sandboxRuns, eq(sandboxRuns.id, moduleBuilds.testedInRun))
        .where(inArray(sandboxRuns.sandboxId, [...sandboxIds]))
        .orderBy(sandboxRuns.sandboxId, desc(moduleBuilds.approvedAt), desc(moduleBuilds.id));
    },
    async lockReleases() {
      await orm.execute(sql`set transaction isolation level read committed`);
      await orm.execute(
        sql`select pg_advisory_xact_lock(${RELEASE_LOCK_NAMESPACE}::int, ${RELEASE_LOCK_KEY}::int)`,
      );
    },
    latestActivation: () => latestActivated(orm, startupColumns),
    async pendingRelease() {
      const [row] = await orm.select(startupColumns).from(moduleBuilds).where(releaseInProgress);
      return row ?? null;
    },
    async pendingPublishAttempt() {
      const [row] = await select().where(releaseInProgress);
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
        .returning({ id: moduleBuilds.id });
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
      const latest = await latestActivated(db, buildColumns);
      const pending = includeAttempt ? await builds.pendingPublishAttempt() : null;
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
