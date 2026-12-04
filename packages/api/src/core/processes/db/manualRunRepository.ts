import { and, eq, isNotNull, isNull, lt, max, sql } from "drizzle-orm";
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
  /**
   * Holds the manual process keyed `<moduleId>/<key>` until the transaction ends, so a workspace
   * reset and an event moving its tasks wait; others that hold it go on together.
   */
  holdProcess(key: string): Promise<void>;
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
  /**
   * The runs among these a person started that are in progress, locked until the transaction ends,
   * each with its open visit's task read after any save that held the run.
   */
  lockLeftRuns(ids: readonly string[]): Promise<RunToEnd[]>;
  /** Cancels the runs among these a person started that are in progress; returns their ids. */
  cancelRuns(
    ids: readonly string[],
    at: Date,
    cause: CancelCause,
    reason: string,
  ): Promise<string[]>;
  /** Cancels the run if in progress, whatever its open visit waits for. */
  cancelRun(id: string, at: Date, cause: CancelCause, reason: string): Promise<void>;
  /**
   * As `lockLeftRuns`, the runs a person started whose latest visit is older than `before`, so a
   * save that held one and added a visit keeps it out; a run another transaction holds is skipped.
   */
  lockIdleRuns(before: Date): Promise<RunToEnd[]>;
  /**
   * The run with its process key and stored definition and its visits in order, in one snapshot;
   * null when not stored, or not started by `startedByUserId` when that is given.
   */
  readRun(id: string, startedByUserId: string | null): Promise<StoredManualRun | null>;
}

/** A run that may end, with the task its open visit waits for, if any. */
export interface RunToEnd {
  id: string;
  taskId: string | null;
}

/** A run a person started, or one an event started about its record, which has no person. */
export type NewManualRun = {
  id: string;
  processId: string;
  processVersionId: string;
  recordType: string;
  recordId: string;
  subjectEmployeeId: string | null;
  /** Opened without a record, so about its starter; false when left out. */
  subjectIsStarter?: boolean;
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
  /** The event that started the run; null for one a person started. */
  triggerEvent: TriggerEvent | null;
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
  /** Opened without a record, so its pages show no subject. */
  subjectIsStarter: boolean;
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

    async holdProcess(key) {
      await orm
        .select({ id: processes.id })
        .from(processes)
        .where(eq(processes.key, key))
        .for("share");
    },

    async lockRun(id) {
      const [run] = await orm
        .select({
          status: processRuns.status,
          recordType: processRuns.recordType,
          recordId: processRuns.recordId,
          subjectEmployeeId: processRuns.subjectEmployeeId,
          startedByEmployeeId: processRuns.startedByEmployeeId,
          triggerEvent: processRuns.triggerEvent,
        })
        .from(processRuns)
        .where(and(eq(processRuns.id, id), keepsVisits(processRuns.id)))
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
        // A record now, which the run's pages show as its subject.
        .set({ ...subject, subjectIsStarter: false, updatedAt: new Date() })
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
      return openTasksOf(orm, await idle(locked.map(({ id }) => id)));
    },

    async lockLeftRuns(ids) {
      if (ids.length === 0) return [];
      const locked = await orm
        .select({ id: processRuns.id })
        .from(processRuns)
        .where(
          and(
            anyOf(processRuns.id, ids),
            eq(processRuns.startCause, "started_by_person"),
            eq(processRuns.status, "in_progress"),
          ),
        )
        .for("update");
      // A fresh statement, which sees the visit a save that held the run added.
      return openTasksOf(
        orm,
        locked.map(({ id }) => id),
      );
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
          subjectIsStarter: processRuns.subjectIsStarter,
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

/** Each run's open visit's task, or null when its open page goes to its starter. */
async function openTasksOf(orm: Orm, ids: readonly string[]): Promise<RunToEnd[]> {
  if (ids.length === 0) return [];
  const open = await orm
    .select({ id: runVisits.runId, taskId: runVisits.taskId })
    .from(runVisits)
    // Action visits keep no result either, but only a page's visit holds a task.
    .where(and(anyOf(runVisits.runId, ids), isNull(runVisits.result), isNotNull(runVisits.taskId)));
  const tasks = new Map(open.map(({ id, taskId }) => [id, taskId]));
  return ids.map((id) => ({ id, taskId: tasks.get(id) ?? null }));
}
