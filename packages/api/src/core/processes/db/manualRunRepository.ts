import { and, desc, eq, isNull, lt, max, not, sql } from "drizzle-orm";
import { anyOf, ormOf, type Orm, type Tx } from "@broccoli/sdk/db";

import type { ProcessDeclaration } from "@broccoli/sdk/processes";

import type { CancelCause, RunStatus, TriggerEvent } from "../domain";
import { processes, processVersions } from "./processesTable";
import { keepsVisits, processRuns, runVisits } from "./processRunsTable";

/** The stored runs of module processes, with their visits; trusted, the caller checks access. */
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
  /** The run whose open visit this task gives its assignee; null for none. */
  findRunOfTask(taskId: string): Promise<string | null>;
  /** The run of the process in progress about the record, with its open visit; null for none. */
  findRunInProgress(
    processId: string,
    recordType: string,
    recordId: string,
  ): Promise<{ id: string; visit: number; stepKey: string; taskId: string | null } | null>;
  /** Whether any of these tasks gives its assignee a visit still open. */
  holdsOpenPage(taskIds: readonly string[]): Promise<boolean>;
  /** Links the open visit to the task that now gives it to its assignee. */
  setVisitTask(runId: string, visit: number, taskId: string): Promise<void>;
  /** Gives the stored open visit its result; false when it was answered meanwhile. */
  answerVisit(runId: string, visit: NewVisit): Promise<boolean>;
  setSubject(
    runId: string,
    subject: { recordType: string; recordId: string; subjectEmployeeId: string | null },
  ): Promise<void>;
  finishRun(id: string, at: Date): Promise<void>;
  /** Cancels the runs among these a person started that are in progress and wait for nobody's task; returns their ids. */
  cancelRuns(
    ids: readonly string[],
    at: Date,
    cause: CancelCause,
    reason: string,
  ): Promise<string[]>;
  /** Cancels the run if in progress, whatever its open visit waits for. */
  cancelRun(id: string, at: Date, cause: CancelCause, reason: string): Promise<void>;
  /**
   * The ids of runs a person started, in progress and waiting for nobody's task, whose latest visit is older than `before`, locked until the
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

/** A run a person started, or one an event started about its record, which has no person. */
export type NewManualRun = {
  id: string;
  processId: string;
  processVersionId: string;
  recordType: string;
  recordId: string;
  subjectEmployeeId: string | null;
  startDay: string;
} & (
  | { startedByUserId: string; startedByEmployeeId: string | null }
  | { triggerEvent: TriggerEvent; startKey: string }
);

export interface LockedManualRun {
  status: RunStatus;
  recordType: string;
  recordId: string;
  subjectEmployeeId: string | null;
  startedByEmployeeId: string | null;
}

export interface NewVisit {
  visit: number;
  stepKey: string;
  result: string | null;
  values: Record<string, string | null>;
  visitedAt: Date;
  /** The task giving an open page visit to its assignee. */
  taskId?: string | null;
}

export interface StoredManualRun {
  id: string;
  processKey: string;
  /** The definition the run was stored with, which outlives its module. */
  definition: ProcessDeclaration;
  status: RunStatus;
  recordType: string;
  recordId: string;
  startedByUserId: string | null;
  startedByEmployeeId: string | null;
  visits: {
    visit: number;
    stepKey: string;
    result: string | null;
    values: Record<string, string | null>;
    taskId: string | null;
  }[];
}

/** The run's open visit holds a task, so it waits for that task's assignee, not its starter. */
const waitsForTask = sql`exists (select 1 from ${runVisits} where ${runVisits.runId} = ${processRuns.id} and ${runVisits.result} is null and ${runVisits.taskId} is not null)`;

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
        startCause: "triggerEvent" in run ? "started_on_event" : "started_by_person",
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
          startedByEmployeeId: processRuns.startedByEmployeeId,
        })
        .from(processRuns)
        .where(and(eq(processRuns.id, id), keepsVisits(processRuns.id)))
        .for("update");
      return run ?? null;
    },

    async findRunOfTask(taskId) {
      const [visit] = await orm
        .select({ runId: runVisits.runId })
        .from(runVisits)
        .where(eq(runVisits.taskId, taskId));
      return visit?.runId ?? null;
    },

    async findRunInProgress(processId, recordType, recordId) {
      const [open] = await orm
        .select({
          id: processRuns.id,
          visit: runVisits.visit,
          stepKey: runVisits.stepKey,
          taskId: runVisits.taskId,
        })
        .from(processRuns)
        .innerJoin(runVisits, eq(runVisits.runId, processRuns.id))
        .where(
          and(
            eq(processRuns.processId, processId),
            eq(processRuns.recordType, recordType),
            eq(processRuns.recordId, recordId),
            eq(processRuns.status, "in_progress"),
            isNull(runVisits.result),
          ),
        )
        .orderBy(desc(runVisits.visit))
        .limit(1);
      return open ?? null;
    },

    async holdsOpenPage(taskIds) {
      if (taskIds.length === 0) return false;
      const [open] = await orm
        .select({ visit: runVisits.visit })
        .from(runVisits)
        .where(and(anyOf(runVisits.taskId, taskIds), isNull(runVisits.result)))
        .limit(1);
      return open !== undefined;
    },

    async setVisitTask(runId, visit, taskId) {
      await orm
        .update(runVisits)
        .set({ taskId })
        .where(and(eq(runVisits.runId, runId), eq(runVisits.visit, visit)));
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
            not(waitsForTask),
          ),
        )
        .returning({ id: processRuns.id });
      return cancelled.map(({ id }) => id);
    },

    async cancelRun(id, at, cancelCause, cancelReason) {
      await orm
        .update(processRuns)
        .set({ status: "cancelled", cancelledAt: at, cancelCause, cancelReason, updatedAt: at })
        .where(and(eq(processRuns.id, id), eq(processRuns.status, "in_progress")));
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
              not(waitsForTask),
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
          recordType: processRuns.recordType,
          recordId: processRuns.recordId,
          startedByUserId: processRuns.startedByUserId,
          startedByEmployeeId: processRuns.startedByEmployeeId,
          // In the run's own query, so the visits and its status come from one snapshot.
          visits: sql<StoredManualRun["visits"]>`coalesce((
            select json_agg(json_build_object(
              'visit', ${runVisits.visit}, 'stepKey', ${runVisits.stepKey},
              'result', ${runVisits.result}, 'values', ${runVisits.values},
              'taskId', ${runVisits.taskId}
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
            keepsVisits(processRuns.id),
            startedByUserId === null ? undefined : eq(processRuns.startedByUserId, startedByUserId),
          ),
        );
      return run ? { ...run, definition: run.definition as ProcessDeclaration } : null;
    },
  };
}
