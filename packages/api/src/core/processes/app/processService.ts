import { ApplicationError } from "@getbroccoli/sdk";
import { type CalendarDate, dateInLondon, laterOf } from "@getbroccoli/sdk/dates";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";
import type { Connection, PageArgs } from "@getbroccoli/sdk/db";
import type { HistoryLine, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { createRecordHistoryReaderService, createRecordHistoryService } from "../../records";
import type {
  ApproveTasksInput,
  ApproveTasksResult,
  ReadTaskDecisionItems,
  TaskService,
} from "../../tasks";
import {
  processBuilderRepository,
  processRepository,
  processVersionRepository,
  type StoredProcess,
} from "../db";
import {
  FROM_EVENT,
  recordFieldsNamedBy,
  type RecordFieldUses,
  type StoredProcessDefinition,
  type TriggeringEvents,
} from "../domain";
import type { EventRunService } from "./eventRunService";
import {
  createApprovalDecisionService,
  type ApprovalDecisionService,
  type ApprovalTaskDecision,
} from "./approvalDecisionService";
import { processRecordType } from "./processRecordType";
import type {
  PeoplePort,
  ReadApprovalItemIds,
  ReadTaskApprovalRecords,
  WorkingCalendarsPort,
} from "../ports";
import type { Process, ProcessRun, ProcessRunDetails, StepProgress } from "./processViews";
import type { RunCauseReader } from "./runCauses";
import type { NotifyOverdueAssignee, RunDeadlineService } from "./runDeadlineService";
import type { ReadCustomFieldLabel } from "./builderCatalog";
import type { ProcessBuilderService } from "./processBuilderService";
import type { StartFormService } from "./startFormService";
import type { RunLifecycleService } from "./runLifecycleService";
import type { RunReader } from "./runReader";
import { createRunServices } from "./runServices";
import type { RegisteredActions } from "../domain";

/**
 * Processes give people tasks when something happens to a record, and follow each run to its end.
 * Admins turn them on and start runs; a step's assignee finishes it by marking its task done.
 */
export interface ProcessService {
  /** Where admins write processes: their drafts, checks, previews and publishing. */
  builder: ProcessBuilderService;
  /** The forms people start processes with. */
  forms: StartFormService;
  /** Every process, for those who manage the workspace. */
  listProcesses(ctx: SecurityContext): Promise<Process[]>;
  /** Starts new runs automatically from now on, beginning with today's; already on changes nothing. */
  turnOn(ctx: SecurityContext, processKey: string): Promise<Process>;
  /** Stops new automatic runs; runs in progress keep going. */
  turnOff(ctx: SecurityContext, processKey: string): Promise<Process>;
  /** A process's history, newest first, for those who manage the workspace. */
  readProcessHistory(
    ctx: SecurityContext,
    processKey: string,
    args: PageArgs,
  ): Promise<Connection<HistoryLine>>;
  /** An admin starts the process by hand for one record of its record type, whether it is on or off. */
  startRun(
    ctx: SecurityContext,
    input: { processKey: string; recordId: string },
  ): Promise<ProcessRunDetails>;
  readRun(ctx: SecurityContext, runId: string): Promise<ProcessRunDetails>;
  readDeadlineChanges: RunDeadlineService["readDeadlineChanges"];
  changeDeadlines: RunDeadlineService["changeDeadlines"];
  /** The process's runs the caller may read, newest first. */
  listRuns(ctx: SecurityContext, processKey: string): Promise<ProcessRun[]>;
  /**
   * The run behind each of these tasks that the caller holds or asked for, by task id: counts, and
   * the outcome on the outcome step's own task. Tasks no process created are left out.
   */
  readStepProgress(
    ctx: SecurityContext,
    taskIds: readonly string[],
  ): Promise<Map<string, StepProgress>>;
  /**
   * Trusted, for tasks: what the run behind a task calls each of the task's result codes, such as
   * "Rejected" for its Reject button; empty when its step gives no outcome.
   */
  readOutcomeLabels(db: Orm | Tx, taskId: string): Promise<Map<string, string>>;
  /**
   * Trusted, for history: how each of these runs reads as the cause of a change, by run id — its
   * process's name and its outcome; for a record whose history the caller may already read.
   */
  readRunCauses: RunCauseReader["readRunCauses"];
  /**
   * Broccoli's daily pass: starts the runs whose record date has come and cancels runs in
   * progress that can no longer run. One run per transaction, so one failure stops no other.
   */
  startDueRuns(
    ctx: SecurityContext,
    today: CalendarDate,
  ): Promise<{ runsStarted: number; runsCancelled: number }>;
  /**
   * Trusted, for resets: locks every process until the transaction ends, before the tasks, so a
   * reset waits for a run's start instead of deadlocking with it.
   */
  lockProcesses(ctx: SecurityContext, tx: Tx): Promise<void>;
  /** Back to a fresh workspace: deletes every run, forgets their history, deletes the processes admins made, restores the shipped versions and turns on only the built-in ones; the people's deletion took the tasks. */
  resetProcesses(ctx: SecurityContext, tx: Tx): Promise<void>;
  /**
   * Trusted, as the system, before a transaction commits: starts the in-transaction runs its events
   * trigger and queues the after-commit ones, so either commits with the change or not at all.
   */
  startRunsOnEvents: EventRunService["startRunsOnEvents"];
  /** Trusted, as the system, for an after-commit job: starts its runs in their own transaction. */
  startRunsAfterCommit: EventRunService["startRunsAfterCommit"];
  /** Trusted, before the commit: completes the steps of the tasks its events marked done. */
  completeStepsOfDoneTasks: RunLifecycleService["completeStepsOfDoneTasks"];
  cancelRunOfRecord: RunLifecycleService["cancelRunOfRecord"];
  /** Trusted, for tasks: decides a built-in approval task, or null when the task is not one. */
  decideApproval: ApprovalDecisionService["decide"];
  /** Approves up to 50 open approval tasks, each in its own transaction. */
  approveTasks(ctx: SecurityContext, input: ApproveTasksInput): Promise<ApproveTasksResult>;
  /** Reads the live item rows of these tasks as the caller may see them, by task id. */
  readTaskDecisionItems: ReadTaskDecisionItems;
  /**
   * Trusted, for loading custom fields: the record fields each process may still read, named by its
   * active version or by the version of a run in progress or a queued start, by process key.
   */
  fieldsInUse(tx: Tx): Promise<({ processKey: string } & RecordFieldUses)[]>;
}

/** What processes reads and writes through, and what the modules registered for them. */
export interface ProcessServiceDependencies extends Pick<
  ModuleDependencies,
  "orm" | "transact" | "jobs" | "logger"
> {
  tasks: TaskService;
  people: PeoplePort;
  workingCalendars: WorkingCalendarsPort;
  /** Every registered record type; those with process capabilities may be a run's subject. */
  recordTypes: RecordTypeRegistry;
  triggeringEvents: TriggeringEvents;
  /** The actions modules registered, which action steps name. */
  actions: RegisteredActions;
  /** What a task's approval reads of its subject record, with the reader's own rights. */
  readTaskApprovalRecords: ReadTaskApprovalRecords;
  readApprovalItemIds: ReadApprovalItemIds;
  /** Queues the assignee's email when someone decides one of their tasks for them. */
  notifyDecidedForAssignee?: (
    tx: Tx,
    decision: { taskId: string; assigneeEmployeeId: string; deciderEmployeeId: string },
  ) => Promise<void>;
  /** Queues the assignee's email that their task is overdue; without it nobody is reminded. */
  notifyOverdueAssignee?: NotifyOverdueAssignee;
  /** What admins read for a custom field when they build a process; without it, its id. */
  customFieldLabel?: ReadCustomFieldLabel;
  /** The versions after-commit starts still queued will run, read in `tx`, from the job runner. */
  findQueuedVersionIds(tx: Tx): Promise<string[]>;
  /** The clock: when a process is turned on, and from it today in London. */
  now?: () => Date;
}

export function createProcessService(dependencies: ProcessServiceDependencies): ProcessService {
  const { orm, transact, logger, now = () => new Date() } = dependencies;
  const today = () => dateInLondon(now());
  const runServices = createRunServices(dependencies, today);
  const { definitionOf, starter, reader, lifecycle, causes, deadlines, dueRuns } = runServices;
  const { builder, forms, eventRuns } = runServices;
  const approvalDecisions = createApprovalDecisionService({
    transact,
    tasks: dependencies.tasks,
    people: dependencies.people,
    readTaskApprovalRecords: dependencies.readTaskApprovalRecords,
    readApprovalItemIds: dependencies.readApprovalItemIds,
    logger,
    notifyDecidedForAssignee: dependencies.notifyDecidedForAssignee,
  });
  const historyReader = createRecordHistoryReaderService(orm, { process: processRecordType(orm) });

  return {
    builder,
    forms,

    async listProcesses(ctx) {
      ctx.require("MANAGE_WORKSPACE");
      return (await processRepository(orm).listProcesses()).map(processView);
    },

    async turnOn(ctx, processKey) {
      const process = await switchProcess({ transact, now, reader }, ctx, processKey, true);
      logger.info({ processKey }, "Process turned on");
      const started = await dueRuns.startDueRuns(PrincipalSecurityContext.system(), today());
      logger.info({ processKey, ...started }, "Due runs checked on turning a process on");
      return process;
    },

    async turnOff(ctx, processKey) {
      const process = await switchProcess({ transact, now, reader }, ctx, processKey, false);
      logger.info({ processKey }, "Process turned off");
      return process;
    },

    async readProcessHistory(ctx, processKey, args) {
      ctx.require("MANAGE_WORKSPACE");
      const process = await reader.requireProcess(orm, processKey);
      return historyReader.readHistory(ctx, "process", process.id, args);
    },

    async startRun(ctx, { processKey, recordId }) {
      const process = await reader.requireProcess(orm, processKey);
      const definition = definitionOf(process.activeVersion);
      const { recordType } = definition.subject;
      if (recordType === FROM_EVENT) {
        throw new ApplicationError("CONFLICT", `${process.name} starts only from its event.`);
      }
      if (definition.trigger.kind === "on_form") {
        throw new ApplicationError("CONFLICT", `${process.name} starts only from its form.`);
      }
      const run = await transact(async (tx) => {
        await processRepository(tx).lockProcess(process.id);
        // Keyed by the record's own id, such as an employee's lowercase uuid.
        const [found] = await starter.readRecordSubjects(tx, recordType, [recordId]);
        if (!found) throw recordNotFound();
        const [canonicalId, subject] = found;
        await ctx.requireInScope("process_run", "create", subject?.id ?? "public");
        if (await processRepository(tx).findRunInProgress(process.id, recordType, canonicalId)) {
          throw new ApplicationError(
            "CONFLICT",
            `${process.name} is already running for ${subject?.firstName ?? "this record"}.`,
          );
        }
        const startDay = laterOf(today(), subject?.startDate ?? null);
        const [started] = await starter.startMany(tx, [
          {
            process,
            definition,
            record: { recordType, recordId: canonicalId },
            subject,
            startCause: "started_by_admin",
            startedByEmployeeId: ctx.user?.employeeId ?? null,
            triggerDate: null,
            triggerEvent: null,
            startKey: null,
            startDay,
          },
        ]);
        return started!;
      });
      logger.info({ runId: run.id, processKey, startCause: run.startCause }, "Process run started");
      return reader.readDetails(run);
    },

    async readRun(ctx, runId) {
      const run = await reader.requireRun(orm, runId);
      await ctx.requireInScope("process_run", "read", run.subjectEmployeeId ?? "public");
      return reader.readDetails(run);
    },

    readDeadlineChanges: (ctx, runId) => deadlines.readDeadlineChanges(ctx, runId),
    changeDeadlines: (ctx, runId, previewed) => deadlines.changeDeadlines(ctx, runId, previewed),

    async listRuns(ctx, processKey) {
      const scope = await ctx.recordScope("process_run", "read");
      const authored = await processBuilderRepository(orm).findProcess(processKey);
      if (authored?.activeVersion === null) return [];
      const process = await reader.requireProcess(orm, processKey);
      const runs = await processRepository(orm).listRuns(process.id, scope);
      return runs.map((run) => reader.view(run, process));
    },

    readStepProgress: (ctx, taskIds) => lifecycle.readStepProgress(ctx, taskIds),

    readOutcomeLabels: (db, taskId) => lifecycle.readOutcomeLabels(db, taskId),

    readRunCauses: (runIds) => causes.readRunCauses(runIds),

    startDueRuns: (ctx, day) => dueRuns.startDueRuns(ctx, day),

    async lockProcesses(ctx, tx) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      await processRepository(tx).lockAllProcesses();
    },

    startRunsOnEvents: (ctx, tx, events) => eventRuns.startRunsOnEvents(ctx, tx, events),

    startRunsAfterCommit: (ctx, job) => eventRuns.startRunsAfterCommit(ctx, job),

    completeStepsOfDoneTasks: (tx, events) => lifecycle.completeStepsOfDoneTasks(tx, events),
    cancelRunOfRecord: (tx, withdrawal) => lifecycle.cancelRunOfRecord(tx, withdrawal),
    decideApproval: (ctx, tx, decision: ApprovalTaskDecision) =>
      approvalDecisions.decide(ctx, tx, decision),
    approveTasks: (ctx, input) => approvalDecisions.approveTasks(ctx, input),
    readTaskDecisionItems: approvalDecisions.readTaskDecisionItems,

    async fieldsInUse(tx) {
      // A queued start runs the version it carries, which may no longer be active.
      const versions = await processVersionRepository(tx).findVersionsInUse(
        await dependencies.findQueuedVersionIds(tx),
      );
      return versions.map(({ processKey, definition }) => ({
        processKey,
        ...recordFieldsNamedBy(definition as StoredProcessDefinition, dependencies),
      }));
    },

    async resetProcesses(ctx, tx) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      await processRepository(tx).reset();
      await processBuilderRepository(tx).resetToShipped();
      await history.purge(tx, "process");
    },
  };
}

async function switchProcess(
  { transact, now, reader }: { transact: Transact; now: () => Date; reader: RunReader },
  ctx: SecurityContext,
  processKey: string,
  on: boolean,
): Promise<Process> {
  ctx.require("MANAGE_WORKSPACE");
  return transact(async (tx) => {
    const processes = processRepository(tx);
    const process = await reader.requireProcess(tx, processKey);
    await processes.lockProcess(process.id);
    const wasOn = (await reader.requireProcess(tx, processKey)).turnedOnAt !== null;
    if (wasOn !== on) {
      await processes.setTurnedOnAt(process.id, on ? now() : null);
      await history.append(ctx, tx, {
        recordType: "process",
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [
          {
            recordId: process.id,
            changes: [{ field: "isOn", oldValue: String(wasOn), newValue: String(on) }],
          },
        ],
      });
    }
    return processView(await reader.requireProcess(tx, processKey));
  });
}

function processView({
  id,
  key,
  name,
  description,
  turnedOnAt,
  activeVersion,
}: StoredProcess): Process {
  return {
    id,
    key,
    name,
    description,
    isOn: turnedOnAt !== null,
    turnedOnAt,
    activeVersion: { id: activeVersion.id, version: activeVersion.version },
  };
}

function recordNotFound(): ApplicationError {
  return new ApplicationError("NOT_FOUND", "No record has this id.");
}

const history = createRecordHistoryService();
