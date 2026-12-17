import type { Logger } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { TaskService } from "../../tasks";
import { processRepository, processVersionRepository, runStepRepository } from "../db";
import {
  type ActionStep,
  type ProcessDefinition,
  type ProcessRun,
  type ProcessRunFields,
  decideWaitingSteps,
  readStoredDefinition,
  recordEmployeeFields,
  type RunStep,
  startReadySteps,
  type StepStart,
  type TriggerEvent,
} from "../domain";
import type { PeoplePort, RunSubject, WorkingCalendarsPort } from "../ports";
import { approvalRequesterOf, assigneeFrom, logApprovalFallbacks } from "./approvalStepAssignment";
import { readAssigneeCandidates } from "./readAssigneeCandidates";
import type { RegisteredActions } from "../domain";
import type { DefinitionReader, ProcessRecordTypes } from "./runStarter";
import { filled } from "./stepTaskText";
import { createStepTasks, type StepsPlan, waitingRow, withTaskIds } from "./stepTasks";

export { PROCESS_STEP_TO_DO } from "./stepTasks";

/** Starts a run's steps: who gets each step's task, the task, and its due date. */
export interface StepStarter {
  /**
   * The first steps of runs about to start: those waiting for nothing, or only for skipped
   * steps, start with assignees found on each run's start day; the others wait.
   */
  planFirstSteps(tx: Tx, runs: readonly FirstStepsInput[]): Promise<FirstSteps[]>;
  /**
   * Trusted: creates the first steps' tasks as Broccoli, stores every step of the runs, then runs
   * the actions of their completed action steps.
   */
  saveFirstSteps(tx: Tx, runs: readonly NewRunSteps[]): Promise<void>;
  /**
   * Trusted, under the run's lock: starts its waiting steps that their join lets start, giving
   * their tasks to whom their rules name on `day` and running their actions, marks those that never
   * can not reached, and saves them. Returns the run with them, finished when nothing is left to do.
   */
  startReadySteps(tx: Tx, run: ProcessRun, day: CalendarDate): Promise<ProcessRun>;
  /** Each step's title as its task gets it, in the order the run's version lists the steps. */
  stepTitles(tx: Tx, run: ProcessRunFields): Promise<Map<string, string>>;
}

/** What a new run's first steps need, before the run is stored. */
export interface FirstStepsInput {
  definition: ProcessDefinition;
  /** The process's key and whether Broccoli built it, for the approval runtime rules. */
  processKey: string;
  builtIn: boolean;
  /** The record the run is about, whose employee fields an assignee rule may name. */
  record: { recordType: string; recordId: string };
  subject: RunSubject | null;
  triggerEvent: TriggerEvent | null;
  /** The day its first steps' assignees are found on, and its due dates count from. */
  startDay: CalendarDate;
}

/** A new run's steps as they start: those started or completed, and the progress of every step. */
export interface FirstSteps {
  starts: StepStart[];
  /** Action steps completed with the run, whose actions run once it is stored. */
  completedActions: ActionStep[];
  progress: RunStep[];
}

/** A stored new run with its first steps, to save. */
export interface NewRunSteps extends FirstStepsInput {
  run: ProcessRunFields;
  first: FirstSteps;
}

/** What starting steps reads and writes through. */
export interface StepStarterDependencies {
  tasks: TaskService;
  people: PeoplePort;
  workingCalendars: WorkingCalendarsPort;
  definitionOf: DefinitionReader;
  recordTypes: ProcessRecordTypes;
  actions: RegisteredActions;
  logger: Logger;
}

export function createStepStarter(dependencies: StepStarterDependencies): StepStarter {
  const { tasks, people, workingCalendars, recordTypes, logger } = dependencies;
  const taskMaker = { tasks, workingCalendars };
  return {
    async planFirstSteps(tx, runs) {
      const candidates = await readAssigneeCandidates(
        { people, recordTypes },
        tx,
        runs.map(
          ({ subject, startDay, definition, record, processKey, builtIn, triggerEvent }) => ({
            subject,
            day: startDay,
            employeeFields: recordEmployeeFields(definition),
            record,
            processKey,
            requesterEmployeeId: approvalRequesterOf(processKey, builtIn, triggerEvent),
          }),
        ),
      );
      const now = new Date();
      return runs.map(({ definition, processKey, builtIn, triggerEvent }, index) =>
        startReadySteps(
          definition.steps,
          definition.steps.map(({ key }) => waitingRow(key)),
          assigneeFrom(candidates[index]!, { processKey, builtIn, triggerEvent }),
          now,
        ),
      );
    },

    async saveFirstSteps(tx, runs) {
      const plans = runs.map(({ first, ...run }) => ({ ...run, starts: first.starts }));
      const taskIds = await createStepTasks(taskMaker, tx, plans);
      const progress = runs.map(({ run, first }) =>
        first.progress.map((row) => ({ ...row, runId: run.id })),
      );
      await runStepRepository(tx).insertSteps(withTaskIds(plans, progress, taskIds).flat());
      for (const { run, first, processKey, builtIn } of runs) {
        logApprovalFallbacks(logger, run.id, processKey, builtIn, first.progress);
      }
      for (const { run, first } of runs) {
        await runActions(dependencies, tx, run, first.completedActions);
      }
    },

    async startReadySteps(tx, run, day) {
      try {
        return await startReadyStepsOf(dependencies, tx, run, day);
      } catch (error) {
        const kind = (error as Error | undefined)?.constructor?.name;
        logger.error(
          { runId: run.id, kind },
          "Process steps not started, so the mark done rolls back",
        );
        throw error;
      }
    },

    async stepTitles(tx, run) {
      const [version] = await processVersionRepository(tx).findVersions([run.processVersionId]);
      // Titles show runs that may have ended long ago, so they read the version's shape alone.
      const { steps } = readStoredDefinition(version!.schemaVersion, version!.definition);
      const subject = await readSubject(people, tx, run);
      return new Map(
        steps.map((step) => [
          step.key,
          // An action step has no title of its own yet; its action's name stands for it.
          step.kind === "task"
            ? filled(step.task.title, subject, run.triggerEvent)
            : step.action.name,
        ]),
      );
    },
  };
}

/**
 * Starts the run's ready steps with their tasks, marks the not reached, and saves them; the run as
 * it was when no waiting step is decided.
 */
async function startReadyStepsOf(
  dependencies: StepStarterDependencies,
  tx: Tx,
  run: ProcessRun,
  day: CalendarDate,
): Promise<ProcessRun> {
  const { people, definitionOf, recordTypes } = dependencies;
  if (!run.steps.some(({ status }) => status === "step_waiting_to_start")) return run;
  const processes = processRepository(tx);
  const [version] = await processVersionRepository(tx).findVersions([run.processVersionId]);
  const definition = definitionOf(version!);
  const { ready, notReached } = decideWaitingSteps(definition.steps, run.steps);
  if (ready.length + notReached.length === 0) return run;
  const subject = await readSubject(people, tx, run);
  const record = { recordType: run.recordType, recordId: run.recordId };
  const now = new Date();
  const [process] = await processes.findProcessesByIds([run.processId]);
  const processKey = process!.key;
  const builtIn = process!.builtIn;
  const [candidates] = await readAssigneeCandidates({ people, recordTypes }, tx, [
    {
      subject,
      day,
      employeeFields: recordEmployeeFields(definition),
      record,
      processKey,
      requesterEmployeeId: approvalRequesterOf(processKey, builtIn, run.triggerEvent),
    },
  ]);
  const next = startReadySteps(
    definition.steps,
    run.steps,
    assigneeFrom(candidates!, { processKey, builtIn, triggerEvent: run.triggerEvent }),
    now,
  );
  logStartedFallbacks(dependencies, { run, processKey, builtIn, next });
  const plan: StepsPlan = {
    run,
    record,
    processKey,
    builtIn,
    triggerEvent: run.triggerEvent,
    subject,
    startDay: run.startDay,
    definition,
    starts: next.starts,
  };
  return saveDecidedSteps(dependencies, tx, { run, plan, next, now });
}

async function saveDecidedSteps(
  dependencies: StepStarterDependencies,
  tx: Tx,
  {
    run,
    plan,
    next,
    now,
  }: {
    run: ProcessRun;
    plan: StepsPlan;
    next: ReturnType<typeof startReadySteps>;
    now: Date;
  },
): Promise<ProcessRun> {
  const { tasks, workingCalendars } = dependencies;
  const statusBefore = new Map(run.steps.map(({ stepKey, status }) => [stepKey, status]));
  const [decided] = withTaskIds(
    [plan],
    [next.progress.filter(({ stepKey, status }) => status !== statusBefore.get(stepKey))],
    await createStepTasks({ tasks, workingCalendars }, tx, [plan]),
  );
  await runStepRepository(tx).saveDecidedSteps(decided!);
  const changed = run.withDecidedSteps(decided!, now);
  await runActions(dependencies, tx, changed, next.completedActions);
  return changed;
}

function logStartedFallbacks(
  dependencies: StepStarterDependencies,
  {
    run,
    processKey,
    builtIn,
    next,
  }: {
    run: ProcessRun;
    processKey: string;
    builtIn: boolean;
    next: ReturnType<typeof startReadySteps>;
  },
): void {
  const startedKeys = new Set(next.starts.map(({ step }) => step.key));
  logApprovalFallbacks(
    dependencies.logger,
    run.id,
    processKey,
    builtIn,
    next.progress.filter(
      ({ stepKey, status }) =>
        status === "step_awaiting_task_completion" && startedKeys.has(stepKey),
    ),
  );
}

/**
 * Runs the actions of these completed steps in order, as Broccoli. A failure is logged with its
 * step and rethrown, so the transaction that completed them rolls back.
 */
async function runActions(
  { actions, logger }: Pick<StepStarterDependencies, "actions" | "logger">,
  tx: Tx,
  run: ProcessRunFields,
  steps: readonly ActionStep[],
): Promise<void> {
  for (const { key, action } of steps) {
    try {
      const system = PrincipalSecurityContext.system();
      await actions[action.name]!.run(system, tx, {
        run,
        step: { key },
        params: action.params,
        author: system,
        cause: { kind: "PROCESS_RUN", ref: run.id },
      });
    } catch (error) {
      const kind = (error as Error | undefined)?.constructor?.name;
      logger.error(
        { runId: run.id, stepKey: key, action: action.name, kind },
        "Process action failed, so its transaction rolls back",
      );
      throw error;
    }
  }
}

async function readSubject(
  people: PeoplePort,
  tx: Tx,
  { subjectEmployeeId }: ProcessRunFields,
): Promise<RunSubject | null> {
  if (!subjectEmployeeId) return null;
  return (await people.readPeople(tx, [subjectEmployeeId])).get(subjectEmployeeId) ?? null;
}
