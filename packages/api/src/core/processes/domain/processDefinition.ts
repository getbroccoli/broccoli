import { z } from "zod";
import type { AssigneeRule } from "@getbroccoli/sdk/processes";
import type { ChoiceTaskResultForm } from "@getbroccoli/sdk/tasks";

import { definitionProblemsOf } from "./definitionProblems";
import { definitionSchema, STEP_JOINS } from "./definitionSchema";
import type { ApprovalRule } from "./processApproval";
import type { FormTrigger } from "./startForm";
import type { StepDay, StepDueDay } from "./stepDay";
import type { ListClause, ValueClause } from "./valueClauses";

export type { AssigneeRule };

/** The shape of `process_versions.definition` this code reads; a migration moves older shapes on. */
export const PROCESS_DEFINITION_SCHEMA_VERSION = 1;

/** The ready-made process that welcomes a new starter on their start date. */
export const WELCOME_NEW_STARTER = "welcome_new_starter";

/** The ready-made example of an onboarding whose steps wait for others and branch on a result. */
export const ONBOARDING_EXAMPLE = "onboarding_example";

/**
 * What one version of a process does; its steps are listed in display order, and those that wait
 * for nothing start with the run.
 */
export interface ProcessDefinition {
  /** The record a run is about, the trigger's record type; `from_event` when each event names its own. */
  subject: { recordType: string };
  trigger: RecordDateTrigger | EventTrigger | FormTrigger;
  /** The people its steps name by role, such as IT, so changing one changes every step it does. */
  roles?: ProcessRole[];
  steps: ProcessStep[];
  /** The step whose result is the run's outcome, such as an approval's decision; null for none. */
  outcome: OutcomeRule | null;
  /** How several steps' decisions approve the run together; none when one step or nobody decides. */
  approval?: ApprovalRule | null;
}

/** A responsibility in one process and the person who holds it. */
export interface ProcessRole {
  key: string;
  /** As admins and previews read it, such as "IT". */
  name: string;
  employeeId: string;
}

/** Who gets a step's task: what modules may name, or a role of the process itself. */
export type StepAssigneeRule =
  | { kind: "subject" | "subjects_manager" | "workspace_owner"; otherwise?: StepAssigneeRule }
  | { kind: "record_employee"; field: string; otherwise?: StepAssigneeRule }
  | { kind: "process_role"; role: string; otherwise?: StepAssigneeRule };

/** A form's runs are about a person. */
export const FORM_RECORD_TYPE = "employee";

/** The record type of a process whose triggering event names each record's type in its payload. */
export const FROM_EVENT = "from_event";

/** A definition as stored and written: an `after` entry may be a step key, `after` and `join` missing. */
export type StoredProcessDefinition = z.input<typeof definitionSchema>;

/** What the modules registered that a definition may name. */
export interface ProcessCatalog {
  /**
   * Record types a run may be about, with the date fields an `on_record_date` trigger may name and
   * the employee fields a `record_employee` assignee may name.
   */
  recordTypes: Readonly<
    Record<string, { dateFields: readonly string[]; employeeFields?: readonly string[] }>
  >;
  /**
   * Events that may start a run, with the record type each is about, or the payload field naming it
   * when that is `from_event`.
   */
  triggeringEvents: Readonly<Record<string, { recordType: string; recordTypeField?: string }>>;
  /** Actions an action step may name, with the schema of their params and the employee fields they read. */
  actions: ActionCatalog;
}

/** Actions by name, with the schema of their params and the record's employee fields those name. */
export type ActionCatalog = Readonly<
  Record<string, { params: z.ZodType; employeeFieldsOf?(params: unknown): string[] }>
>;

/** The step that gives a run its outcome, and how people read each result as an outcome. */
export interface OutcomeRule {
  step: string;
  /** Labels by result code, such as `rejected: "Rejected"`; a code left out reads as its option's label. */
  labels: Record<string, string>;
}

/** Starts a run on a date of the subject record, plus an offset, by a daily pass. */
export interface RecordDateTrigger {
  kind: "on_record_date";
  recordType: string;
  /** One of the date fields its record type registered, such as an employee's `startDate`. */
  dateField: string;
  offset: DayOffset;
  /** How many days after that date a missed run still starts. */
  maxDaysLate: number;
}

/** Starts a run for each record an event is about. */
export type EventTrigger = {
  kind: "on_event";
  /** An event a module registered as triggering. */
  event: string;
  /**
   * Only events whose payload field holds one of `in`, or none of `notIn`; a missing field is null.
   * Of a list every clause must hold, such as an old status and the new one.
   */
  when?: ListClause | ListClause[];
} & (
  | /** Inside the transaction that published the event: a run that fails fails the change. */
    { run: "in_same_transaction"; faultMode: "rollback_transaction" }
    /** In a job queued with the change, after it commits: retried, never failing the change. */
  | { run: "after_commit" }
);

export type StepJoin = (typeof STEP_JOINS)[number];

/** What every step has, whatever its kind: its key and the steps it waits for. */
export interface StepBase {
  key: string;
  /** The steps it waits for, as `join` says; none starts it with the run. */
  after: AfterEntry[];
  join: StepJoin;
  /** What must hold about the values the run started with; the step is skipped otherwise. */
  onlyWhen?: ValueClause[];
  /** The day it starts at the earliest, once the steps it waits for let it. */
  startOn?: StepDay;
}

/** One step of a process: a person's task, or an action Broccoli runs. */
export type ProcessStep = TaskStep | ActionStep;

/** A step that gives one person a task. */
export interface TaskStep extends StepBase {
  kind: "task";
  task: StepTask;
}

/** A step that runs an action a module registered, and completes when it returns. */
export interface ActionStep extends StepBase {
  kind: "action";
  /** A registered action's name, and its params as its schema parsed them. */
  action: { name: string; params: unknown };
}

/**
 * One step a step waits for: met once it is completed or skipped, or with `when`, only once it is
 * completed with that result. Stored as the step's key alone when there is no `when`.
 */
export interface AfterEntry {
  step: string;
  when: { result: string } | null;
  /**
   * Repeats the step instead of holding it: each time the entry is met, the step and every step
   * after it wait again, such as a check done again after its repair.
   */
  again?: true;
}

/** The task a task step gives; `title` and `description` may name `{firstName}`. */
export interface StepTask {
  assignee: StepAssigneeRule;
  title: string;
  description: string | null;
  due: StepDueDay;
  /** Reminds the assignee once, the day after the due date, while the task is open. */
  remindWhenOverdue?: boolean;
  /** What the task asks its assignee to give when they mark it done; copied onto the task. */
  resultForm: ChoiceTaskResultForm | null;
  /** Who the task names as having asked for it; nobody when left out. */
  askedBy?: AskedByRule | null;
}

/** The employee whose id the trigger event's payload holds in `field`, such as an approval's requester. */
export interface AskedByRule {
  kind: "event_employee";
  field: string;
}

/** Days before (negative) or after (positive) a date. */
export interface DayOffset {
  amount: number;
  unit: "calendar_days" | "business_days";
}

/** Reads a stored definition, refusing a shape, trigger, record type or step this code cannot run. */
export function parseProcessDefinition(
  schemaVersion: number,
  definition: unknown,
  catalog: ProcessCatalog,
): ProcessDefinition {
  refuseUnknownSchemaVersion(schemaVersion);
  refuseUnbuiltTrigger(definition, catalog);
  refuseUnbuiltStepKinds(definition);
  const parsed: ProcessDefinition = definitionSchema.parse(definition);
  const steps = parsed.steps.map((step) => withParsedParams(step, catalog));
  const [problem] = definitionProblemsOf(parsed, catalog);
  if (problem) throw new Error(problem.message);
  return { ...parsed, steps };
}

/**
 * A stored definition's shape alone, for showing a run: its version may name a field or action that
 * is no longer registered, which only running it needs.
 */
export function readStoredDefinition(
  schemaVersion: number,
  definition: unknown,
): ProcessDefinition {
  refuseUnknownSchemaVersion(schemaVersion);
  return definitionSchema.parse(definition);
}

/** The task steps among these, in their order. */
export function taskStepsOf(steps: readonly ProcessStep[]): TaskStep[] {
  return steps.flatMap((step) => (step.kind === "task" ? [step] : []));
}

const UNBUILT_TRIGGER_KINDS = new Set(["on_record_created", "on_record_changed", "on_schedule"]);

const UNBUILT_STEP_KINDS = new Set(["wait", "subprocess", "agent", "end"]);

function refuseUnbuiltTrigger(definition: unknown, { triggeringEvents }: ProcessCatalog): void {
  const trigger = (definition as { trigger?: { kind?: unknown; event?: unknown } } | null)?.trigger;
  if (typeof trigger?.kind === "string" && UNBUILT_TRIGGER_KINDS.has(trigger.kind)) {
    throw new Error(`Trigger kind ${trigger.kind} is not built.`);
  }
  if (trigger?.kind === "on_event" && !Object.hasOwn(triggeringEvents, String(trigger.event))) {
    throw new Error(`Event ${String(trigger.event)} cannot trigger a process.`);
  }
}

function refuseUnbuiltStepKinds(definition: unknown): void {
  const steps = (definition as { steps?: unknown } | null)?.steps;
  if (!Array.isArray(steps)) return;
  for (const step of steps as ({ kind?: unknown } | null)[]) {
    if (typeof step?.kind === "string" && UNBUILT_STEP_KINDS.has(step.kind)) {
      throw new Error(`Step kind ${step.kind} is not built.`);
    }
  }
}

/** An action step with its params as its registered action's schema parses them. */
function withParsedParams(step: ProcessStep, { actions }: ProcessCatalog): ProcessStep {
  if (step.kind !== "action") return step;
  const { name, params } = step.action;
  if (!Object.hasOwn(actions, name)) throw new Error(`Action ${name} is not registered.`);
  const parsed = actions[name]!.params.safeParse(params);
  if (!parsed.success) {
    throw new Error(
      `Step ${step.key} has bad params for action ${name}: ${z.prettifyError(parsed.error)}`,
    );
  }
  return { ...step, action: { name, params: parsed.data } };
}

function refuseUnknownSchemaVersion(schemaVersion: number): void {
  if (schemaVersion !== PROCESS_DEFINITION_SCHEMA_VERSION) {
    throw new Error(`Process definition schema version ${schemaVersion} is not known.`);
  }
}
