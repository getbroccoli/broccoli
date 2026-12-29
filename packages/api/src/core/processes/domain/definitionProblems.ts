import { rolesOfRule } from "./assigneeRule";
import { APPROVAL_RESULTS, APPROVAL_STEP, withApprovalStep } from "./processApproval";
import {
  FORM_RECORD_TYPE,
  FROM_EVENT,
  type ProcessCatalog,
  type ProcessDefinition,
  type ProcessStep,
  type StepBase,
  taskStepsOf,
} from "./processDefinition";
import { unlistedEmployeeFields } from "./recordFields";
import { stepsAfter } from "./repeatedSteps";
import { stepsOnCycle } from "./stepCycles";
import { recordDateFieldsOf, stepDaysOf } from "./stepDay";

/** One reason a well-formed definition cannot run. */
export interface DefinitionProblem {
  code: DefinitionProblemCode;
  /** The step to change; null when the problem is the trigger's or the whole process's. */
  stepKey: string | null;
  /** The step, field, role or result it is about, as the definition names it; null for none. */
  about: string | null;
  /** For logs and thrown errors; screens word the code themselves. */
  message: string;
}

export const DEFINITION_PROBLEM_CODES = [
  "RECORD_TYPE_CANNOT_BE_SUBJECT",
  "DATE_FIELD_UNKNOWN",
  "SUBJECT_DIFFERS_FROM_TRIGGER",
  "STEP_KEY_USED_TWICE",
  "STEP_WAITS_FOR_ITSELF",
  "STEP_WAITS_FOR_UNKNOWN_STEP",
  "STEP_WAITS_FOR_STEP_TWICE",
  "STEP_REPEATED_BY_EARLIER_STEP",
  "STEP_REPEATED_BY_ACTION",
  "STEPS_WAIT_FOR_EACH_OTHER",
  "RESULT_NOT_OFFERED",
  "OUTCOME_WITHOUT_RESULT",
  "APPROVAL_STEP_CANNOT_APPROVE",
  "APPROVAL_NEEDS_TOO_MANY",
  "ROLE_KEY_USED_TWICE",
  "ROLE_UNKNOWN",
  "OFFSET_TOO_LONG",
  "FORM_FIELD_KEY_USED_TWICE",
  "CONDITION_FIELD_UNKNOWN",
  "CONDITION_VALUE_NOT_OFFERED",
  "EMPLOYEE_FIELD_UNKNOWN",
] as const;

export type DefinitionProblemCode = (typeof DEFINITION_PROBLEM_CODES)[number];

/** Every reason this definition, of a trigger the catalog knows, cannot run; none when it can. */
export function definitionProblemsOf(
  definition: ProcessDefinition,
  catalog: ProcessCatalog,
): DefinitionProblem[] {
  const { steps } = definition;
  return [
    ...recordProblems(definition, catalog),
    ...subjectProblems(definition, catalog),
    ...repeatedKeyProblems(steps),
    ...waitProblems(definition),
    ...resultProblems(definition),
    ...outcomeProblems(definition),
    ...approvalProblems(definition),
    ...roleProblems(definition),
    ...stepDateProblems(definition, catalog),
    ...offsetProblems(definition),
    ...formProblems(definition),
    ...conditionProblems(definition),
    ...unlistedEmployeeFields(definition, catalog).map(({ field, message }) =>
      problem("EMPLOYEE_FIELD_UNKNOWN", null, field, message),
    ),
  ];
}

function problem(
  code: DefinitionProblemCode,
  stepKey: string | null,
  about: string | null,
  message: string,
): DefinitionProblem {
  return { code, stepKey, about, message };
}

function* recordProblems(
  { subject, trigger }: ProcessDefinition,
  { recordTypes }: ProcessCatalog,
): Generator<DefinitionProblem> {
  const { recordType } = subject;
  if (recordType !== FROM_EVENT && !Object.hasOwn(recordTypes, recordType)) {
    const message = `Record type ${recordType} cannot be the subject of a process.`;
    yield problem("RECORD_TYPE_CANNOT_BE_SUBJECT", null, recordType, message);
  }
  if (
    trigger.kind === "on_record_date" &&
    !recordTypes[trigger.recordType]?.dateFields.includes(trigger.dateField)
  ) {
    yield unknownDateField(trigger.recordType, trigger.dateField);
  }
}

function unknownDateField(recordType: string, field: string): DefinitionProblem {
  const message = `Record type ${recordType} has no date field ${field}.`;
  return problem("DATE_FIELD_UNKNOWN", null, field, message);
}

function* subjectProblems(
  { subject, trigger }: ProcessDefinition,
  { triggeringEvents }: ProcessCatalog,
): Generator<DefinitionProblem> {
  const [recordType, source] = subjectOfTrigger(trigger, triggeringEvents);
  if (subject.recordType === recordType) return;
  const message = `The subject ${subject.recordType} differs from the record type ${recordType} of ${source}.`;
  yield problem("SUBJECT_DIFFERS_FROM_TRIGGER", null, subject.recordType, message);
}

/** The record type a trigger's runs are about, and how a message names the trigger. */
function subjectOfTrigger(
  trigger: ProcessDefinition["trigger"],
  triggeringEvents: ProcessCatalog["triggeringEvents"],
): [string, string] {
  switch (trigger.kind) {
    case "on_event":
      return [triggeringEvents[trigger.event]!.recordType, `event ${trigger.event}`];
    case "on_form":
      return [FORM_RECORD_TYPE, "its start form"];
    case "on_record_date":
      return [trigger.recordType, `trigger ${trigger.kind}`];
  }
}

function* repeatedKeyProblems(steps: readonly StepBase[]): Generator<DefinitionProblem> {
  const seen = new Set([APPROVAL_STEP]);
  for (const { key } of steps) {
    if (seen.has(key)) {
      yield problem("STEP_KEY_USED_TWICE", key, key, `Step key ${key} is used twice.`);
    }
    seen.add(key);
  }
}

/** A step waiting for a step that does not exist, for itself, twice, or in a cycle. */
function* waitProblems({ approval, steps }: ProcessDefinition): Generator<DefinitionProblem> {
  const kindOf = new Map(steps.map(({ key, kind }) => [key, kind]));
  const known = withApprovalStep(steps, approval);
  // It completes unseen, as an action does.
  if (approval) kindOf.set(APPROVAL_STEP, "action");
  for (const { key, after } of steps) {
    const listed = new Set<string>();
    for (const { step: waitedFor, again } of after) {
      if (waitedFor === key) {
        yield problem("STEP_WAITS_FOR_ITSELF", key, key, `Step ${key} waits for itself.`);
        continue;
      }
      if (!kindOf.has(waitedFor)) {
        const message = `Step ${key} waits for ${waitedFor}, which is not a step.`;
        yield problem("STEP_WAITS_FOR_UNKNOWN_STEP", key, waitedFor, message);
        continue;
      }
      if (listed.has(waitedFor)) {
        const message = `Step ${key} lists ${waitedFor} twice.`;
        yield problem("STEP_WAITS_FOR_STEP_TWICE", key, waitedFor, message);
      }
      listed.add(waitedFor);
      if (again) yield* repeatProblems(known, key, waitedFor, kindOf.get(waitedFor)!);
    }
  }
  const waitsOnly = known.map(({ key, after }) => ({
    key,
    after: after.filter(({ again }) => !again),
  }));
  const cycle = stepsOnCycle(waitsOnly).filter(
    (key) =>
      key !== APPROVAL_STEP &&
      !waitsOnly.some((step) => step.key === key && step.after.some((e) => e.step === key)),
  );
  if (cycle.length > 0) {
    const message = `Steps ${cycle.join(", ")} wait for each other.`;
    yield problem("STEPS_WAIT_FOR_EACH_OTHER", cycle[0]!, cycle.join(", "), message);
  }
}

/** A step repeated by one that does not come after it, or by an action, which completes unseen. */
function* repeatProblems(
  steps: readonly StepBase[],
  key: string,
  repeatedBy: string,
  kind: ProcessStep["kind"],
): Generator<DefinitionProblem> {
  if (!stepsAfter(steps, key).has(repeatedBy)) {
    const message = `Step ${key} is repeated by ${repeatedBy}, which does not come after it.`;
    yield problem("STEP_REPEATED_BY_EARLIER_STEP", key, repeatedBy, message);
  }
  if (kind === "action") {
    const message = `Step ${key} is repeated by ${repeatedBy}, which is an action.`;
    yield problem("STEP_REPEATED_BY_ACTION", key, repeatedBy, message);
  }
}

/** A step waiting for a result that the step it names does not ask for. */
function* resultProblems({ approval, steps }: ProcessDefinition): Generator<DefinitionProblem> {
  const resultsOf = new Map<string, readonly string[] | null>(
    // An action step gives no result, so it offers none.
    steps.map((step) => [
      step.key,
      (step.kind === "task" && step.task.resultForm?.options.map(({ code }) => code)) || null,
    ]),
  );
  if (approval) resultsOf.set(APPROVAL_STEP, APPROVAL_RESULTS);
  for (const { key, after } of steps) {
    for (const { step, when } of after) {
      const offered = resultsOf.get(step);
      if (!when || offered === undefined || offered?.includes(when.result)) continue;
      const message = offered
        ? `Step ${key} waits for result ${when.result} of ${step}, which does not offer it.`
        : `Step ${key} waits for a result of ${step}, which asks for none.`;
      yield problem("RESULT_NOT_OFFERED", key, step, message);
    }
  }
}

/** An outcome step that is missing or asks for no result. */
function* outcomeProblems({ outcome, steps }: ProcessDefinition): Generator<DefinitionProblem> {
  if (!outcome) return;
  const step = steps.find(({ key }) => key === outcome.step);
  if (step?.kind === "task" && step.task.resultForm) return;
  const message = step
    ? `Step ${outcome.step} gives the outcome but asks for no result.`
    : `The outcome names ${outcome.step}, which is not a step.`;
  yield problem("OUTCOME_WITHOUT_RESULT", step?.key ?? null, outcome.step, message);
}

/** An approval of steps that cannot approve, or that needs more of them than there are. */
function* approvalProblems({ approval, steps }: ProcessDefinition): Generator<DefinitionProblem> {
  if (!approval) return;
  const taskOf = new Map(taskStepsOf(steps).map(({ key, task }) => [key, task]));
  for (const key of approval.steps) {
    if (taskOf.get(key)?.resultForm?.options.some(({ code }) => code === approval.approvedBy)) {
      continue;
    }
    const message = `Step ${key} decides the approval but offers no ${approval.approvedBy}.`;
    yield problem("APPROVAL_STEP_CANNOT_APPROVE", taskOf.has(key) ? key : null, key, message);
  }
  const deciders = new Set(approval.steps).size;
  if (approval.needed !== "all" && approval.needed > deciders) {
    const message = `The approval needs ${approval.needed} of ${deciders} steps.`;
    yield problem("APPROVAL_NEEDS_TOO_MANY", null, String(approval.needed), message);
  }
}

function* roleProblems({ roles = [], steps }: ProcessDefinition): Generator<DefinitionProblem> {
  const keys = new Set(roles.map(({ key }) => key));
  if (keys.size < roles.length) {
    yield problem("ROLE_KEY_USED_TWICE", null, null, "Two roles have the same key.");
  }
  for (const { key, task } of taskStepsOf(steps)) {
    for (const role of rolesOfRule(task.assignee)) {
      if (keys.has(role)) continue;
      const message = `Step ${key} names the role ${role}, which is not a role.`;
      yield problem("ROLE_UNKNOWN", key, role, message);
    }
  }
}

function* stepDateProblems(
  definition: ProcessDefinition,
  { recordTypes }: ProcessCatalog,
): Generator<DefinitionProblem> {
  const { recordType } = definition.subject;
  for (const field of recordDateFieldsOf(definition)) {
    if (!recordTypes[recordType]?.dateFields.includes(field)) {
      yield unknownDateField(recordType, field);
    }
  }
}

function* offsetProblems(definition: ProcessDefinition): Generator<DefinitionProblem> {
  const { trigger } = definition;
  const offsets = [
    ...(trigger.kind === "on_record_date" ? [{ stepKey: null, day: trigger.offset }] : []),
    ...definition.steps.flatMap((step) =>
      stepDaysOf({ steps: [step] }).map((day) => ({ stepKey: step.key, day })),
    ),
  ];
  for (const { stepKey, day } of offsets) {
    const limit = OFFSET_LIMITS[day.unit];
    if (Math.abs(day.amount) <= limit) continue;
    const message = `An offset of ${day.amount} ${day.unit} is beyond the limit of ${limit}.`;
    yield problem("OFFSET_TOO_LONG", stepKey, String(limit), message);
  }
}

const OFFSET_LIMITS = { calendar_days: 366, business_days: 260 } as const;

function* formProblems({ trigger }: ProcessDefinition): Generator<DefinitionProblem> {
  if (trigger.kind !== "on_form") return;
  const seen = new Set<string>();
  for (const { key } of trigger.fields) {
    if (seen.has(key)) {
      const message = `Form field key ${key} is used twice.`;
      yield problem("FORM_FIELD_KEY_USED_TWICE", null, key, message);
    }
    seen.add(key);
  }
}

/** A step's condition that can never hold, so its step would always be skipped. */
function* conditionProblems({ trigger, steps }: ProcessDefinition): Generator<DefinitionProblem> {
  if (trigger.kind === "on_event") return;
  const fields = trigger.kind === "on_form" ? trigger.fields : [];
  const fieldOf = new Map(fields.map((field) => [field.key, field]));
  for (const { key, onlyWhen = [] } of steps) {
    for (const clause of onlyWhen) {
      const field = fieldOf.get(clause.field);
      if (!field) {
        const message = `Step ${key} has a condition on ${clause.field}, which nothing gives.`;
        yield problem("CONDITION_FIELD_UNKNOWN", key, clause.field, message);
        continue;
      }
      const values = "in" in clause ? clause.in : [];
      const unoffered = values.find((value) => value && field.options?.includes(value) === false);
      if (!unoffered) continue;
      const message = `Step ${key} needs ${unoffered} from ${clause.field}, which is no option.`;
      yield problem("CONDITION_VALUE_NOT_OFFERED", key, unoffered, message);
    }
  }
}
