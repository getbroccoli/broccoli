import { and, eq, lt, max, sql } from "drizzle-orm";
import { anyOf, ormOf, type Orm, type Tx } from "@broccoli/sdk/db";

import type { ManualProcessDeclaration } from "@broccoli/sdk/processes";

import type { CancelCause, RunStatus } from "../domain";
import { processes, processVersions } from "./processesTable";
import { processRuns, runVisits } from "./processRunsTable";

/** The stored runs of manual processes, with their visits; trusted, the caller checks access. */
export interface ManualRunRepository {
  /**
   * The ids of the manual process keyed `<moduleId>/<key>` and of its published version holding
   * this definition, each created the first time it is needed; creating one locks the process until
   * the transaction ends. Such a process has no active version, so the processes people turn on never list it.
   */
  retainDefinition(process: {
    key: string;
    name: string;
    definition: unknown;
  }): Promise<{ processId: string; versionId: string }>;
  insertRun(run: NewManualRun): Promise<void>;
  insertVisits(runId: string, visits: readonly NewVisit[]): Promise<void>;
  /** The run, locked until the transaction ends, so its results take turns; null when it is not stored. */
  lockRun(id: string): Promise<LockedManualRun | null>;
  /** Gives the stored open visit its result; false when it was answered meanwhile. */
  answerVisit(runId: string, visit: NewVisit): Promise<boolean>;
  setSubject(
    runId: string,
    subject: { recordType: string; recordId: string; subjectEmployeeId: string | null },
  ): Promise<void>;
  finishRun(id: string, at: Date): Promise<void>;
  /** Cancels the runs among these still in progress; returns their ids. */
  cancelRuns(
    ids: readonly string[],
    at: Date,
    cause: CancelCause,
    reason: string,
  ): Promise<string[]>;
  /**
   * The ids of runs in progress whose latest visit is older than `before`, locked until the
   * transaction ends, so a save that held one and added a visit keeps it out; a run another
   * transaction holds is skipped.
   */
  lockIdleRuns(before: Date): Promise<string[]>;
  /**
   * The run with its process key and stored definition and its visits in order, in one snapshot;
   * null when not stored, or not started by `startedByUserId` when that is given.
   */
  readRun(id: string, startedByUserId: string | null): Promise<StoredManualRun | null>;
}

export interface NewManualRun {
  id: string;
  processId: string;
  processVersionId: string;
  recordType: string;
  recordId: string;
  subjectEmployeeId: string | null;
  startedByUserId: string;
  startedByEmployeeId: string | null;
  startDay: string;
}

export interface LockedManualRun {
  status: RunStatus;
  recordType: string;
  recordId: string;
  subjectEmployeeId: string | null;
}

export interface NewVisit {
  visit: number;
  stepKey: string;
  result: string | null;
  values: Record<string, string | null>;
  visitedAt: Date;
}

export interface StoredManualRun {
  id: string;
  processKey: string;
  /** The definition the run was stored with, which outlives its module. */
  definition: ManualProcessDeclaration;
  status: RunStatus;
  visits: {
    visit: number;
    stepKey: string;
    result: string | null;
    values: Record<string, string | null>;
  }[];
}

/** Schema version of a manual process's stored definition, which only manual processes read. */
const MANUAL_DEFINITION_SCHEMA_VERSION = 1;

export function manualRunRepository(db: Orm | Tx): ManualRunRepository {
  const orm = ormOf(db);
  return {
    async retainDefinition({ key, name, definition }) {
      const matches = eq(processVersions.definition, sql`${JSON.stringify(definition)}::jsonb`);
      // Without the process lock, so first saves of a stored definition do not wait on each other.
      const [stored] = await orm
        .select({ processId: processes.id, versionId: processVersions.id })
        .from(processes)
        .innerJoin(processVersions, eq(processVersions.processId, processes.id))
        .where(and(eq(processes.key, key), matches));
      if (stored) return stored;
      await orm
        .insert(processes)
        .values({ key, name, description: "" })
        .onConflictDoNothing({ target: processes.key });
      const [process] = await orm
        .select({ id: processes.id })
        .from(processes)
        .where(eq(processes.key, key))
        .for("update");
      const processId = process!.id;
      const [same] = await orm
        .select({ id: processVersions.id })
        .from(processVersions)
        .where(and(eq(processVersions.processId, processId), matches));
      if (same) return { processId, versionId: same.id };
      const [latest] = await orm
        .select({ version: max(processVersions.version) })
        .from(processVersions)
        .where(eq(processVersions.processId, processId));
      const [inserted] = await orm
        .insert(processVersions)
        .values({
          processId,
          version: (latest?.version ?? 0) + 1,
          status: "published",
          definitionSchemaVersion: MANUAL_DEFINITION_SCHEMA_VERSION,
          definition,
        })
        .returning({ id: processVersions.id });
      return { processId, versionId: inserted!.id };
    },

    async insertRun(run) {
      await orm.insert(processRuns).values({
        ...run,
        startCause: "started_by_person",
        startDay: run.startDay as never,
        status: "in_progress",
      });
    },

    async insertVisits(runId, visits) {
      if (visits.length === 0) return;
      await orm.insert(runVisits).values(visits.map((visit) => ({ runId, ...visit })));
    },

    async lockRun(id) {
      const [run] = await orm
        .select({
          status: processRuns.status,
          recordType: processRuns.recordType,
          recordId: processRuns.recordId,
          subjectEmployeeId: processRuns.subjectEmployeeId,
        })
        .from(processRuns)
        .where(and(eq(processRuns.id, id), eq(processRuns.startCause, "started_by_person")))
        .for("update");
      return run ?? null;
    },

    async answerVisit(runId, { visit, result, values }) {
      const answered = await orm
        .update(runVisits)
        .set({ result, values })
        .where(
          and(
            eq(runVisits.runId, runId),
            eq(runVisits.visit, visit),
            sql`${runVisits.result} is null`,
          ),
        )
        .returning({ visit: runVisits.visit });
      return answered.length === 1;
    },

    async setSubject(runId, subject) {
      await orm
        .update(processRuns)
        .set({ ...subject, updatedAt: new Date() })
        .where(eq(processRuns.id, runId));
    },

    async finishRun(id, at) {
      await orm
        .update(processRuns)
        .set({ status: "finished", finishedAt: at, updatedAt: at })
        .where(and(eq(processRuns.id, id), eq(processRuns.status, "in_progress")));
    },

    async cancelRuns(ids, at, cancelCause, cancelReason) {
      if (ids.length === 0) return [];
      const cancelled = await orm
        .update(processRuns)
        .set({ status: "cancelled", cancelledAt: at, cancelCause, cancelReason, updatedAt: at })
        .where(
          and(
            anyOf(processRuns.id, ids),
            eq(processRuns.startCause, "started_by_person"),
            eq(processRuns.status, "in_progress"),
          ),
        )
        .returning({ id: processRuns.id });
      return cancelled.map(({ id }) => id);
    },

    async lockIdleRuns(before) {
      const idle = async (among?: readonly string[]) => {
        const rows = await orm
          .select({ id: processRuns.id })
          .from(processRuns)
          .innerJoin(runVisits, eq(runVisits.runId, processRuns.id))
          .where(
            and(
              eq(processRuns.startCause, "started_by_person"),
              eq(processRuns.status, "in_progress"),
              among && anyOf(processRuns.id, among),
            ),
          )
          .groupBy(processRuns.id)
          .having(lt(max(runVisits.visitedAt), before));
        return rows.map(({ id }) => id);
      };
      const candidates = await idle();
      if (candidates.length === 0) return [];
      // A run a save holds is left for the next check, so one busy run holds up none of the others.
      const locked = await orm
        .select({ id: processRuns.id })
        .from(processRuns)
        .where(anyOf(processRuns.id, candidates))
        .for("update", { skipLocked: true });
      if (locked.length === 0) return [];
      // Read again once locked: a save that held a lock may have added a visit meanwhile.
      return idle(locked.map(({ id }) => id));
    },

    async readRun(id, startedByUserId) {
      const [run] = await orm
        .select({
          id: processRuns.id,
          processKey: processes.key,
          definition: processVersions.definition,
          status: processRuns.status,
          // In the run's own query, so the visits and its status come from one snapshot.
          visits: sql<StoredManualRun["visits"]>`coalesce((
            select json_agg(json_build_object(
              'visit', ${runVisits.visit}, 'stepKey', ${runVisits.stepKey},
              'result', ${runVisits.result}, 'values', ${runVisits.values}
            ) order by ${runVisits.visit})
            from ${runVisits} where ${runVisits.runId} = ${processRuns.id}
          ), '[]'::json)`,
        })
        .from(processRuns)
        .innerJoin(processes, eq(processes.id, processRuns.processId))
        .innerJoin(processVersions, eq(processVersions.id, processRuns.processVersionId))
        .where(
          and(
            eq(processRuns.id, id),
            eq(processRuns.startCause, "started_by_person"),
            startedByUserId === null ? undefined : eq(processRuns.startedByUserId, startedByUserId),
          ),
        );
      return run ? { ...run, definition: run.definition as ManualProcessDeclaration } : null;
    },
  };
}
