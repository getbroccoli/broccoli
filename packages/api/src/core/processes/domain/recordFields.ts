import {
  type ActionCatalog,
  type AssigneeRule,
  FROM_EVENT,
  type ProcessCatalog,
  type ProcessDefinition,
  type StoredProcessDefinition,
} from "./processDefinition";
import { fieldsOfRule } from "./assigneeRule";
import type { CheckedManualProcess, CheckedStep, RegisteredActions } from "./checkManualProcesses";

/** The record types a definition runs on, and the date, employee and custom fields of theirs it reads or writes. */
export interface RecordFieldUses {
  recordTypes: string[];
  dateFields: string[];
  employeeFields: string[];
  customFields: string[];
}

/**
 * The record fields a stored definition names: its trigger's date field, and the employee fields of
 * its task steps' assignees, fallbacks included, and of its actions' params, such as a recipient.
 */
export function recordFieldsNamedBy(
  { subject, trigger, steps }: StoredProcessDefinition,
  catalog: Pick<ProcessCatalog, "actions" | "triggeringEvents">,
): RecordFieldUses {
  return {
    recordTypes:
      subject.recordType === FROM_EVENT
        ? (eventRecordTypes(trigger, catalog) ?? [])
        : [subject.recordType],
    dateFields: trigger.kind === "on_record_date" ? [trigger.dateField] : [],
    employeeFields: [...new Set(steps.flatMap((step) => employeeFieldsOf(step, catalog.actions)))],
    customFields: [],
  };
}

/**
 * The record fields the build's module processes use, by process key: the custom fields their page
 * steps assign to and their actions write, which Settings refuses to lose.
 */
export function moduleProcessFieldUses(
  processes: readonly Pick<
    CheckedManualProcess,
    "moduleId" | "key" | "subjectRecordType" | "steps"
  >[],
  actions: RegisteredActions,
): ({ processKey: string } & RecordFieldUses)[] {
  return processes.map(({ moduleId, key, subjectRecordType, steps }) => ({
    processKey: `${moduleId}/${key}`,
    recordTypes: subjectRecordType === null ? [] : [subjectRecordType],
    dateFields: [],
    employeeFields: [...new Set(steps.flatMap((step) => checkedEmployeeFieldsOf(step, actions)))],
    customFields: [...new Set(steps.flatMap((step) => customFieldsOf(step, actions)))],
  }));
}

/**
 * Refuses an assignee, fallbacks included, or action naming an employee field one of its record
 * types does not list; a process from an event knows its record types only when its `when` lists them.
 */
export function refuseUnlistedEmployeeFields(
  { subject, trigger, steps }: ProcessDefinition,
  catalog: ProcessCatalog,
): void {
  const types =
    subject.recordType === FROM_EVENT ? eventRecordTypes(trigger, catalog) : [subject.recordType];
  for (const field of steps.flatMap((step) => employeeFieldsOf(step, catalog.actions))) {
    if (!types) {
      throw new Error(`A process on its event's record cannot name employee field ${field}.`);
    }
    const unlisted = types.find(
      (type) => !catalog.recordTypes[type]?.employeeFields?.includes(field),
    );
    if (unlisted !== undefined)
      throw new Error(`Record type ${unlisted} has no employee field ${field}.`);
  }
}

/** The record types an event trigger's `when` limits its records to; null when it does not. */
function eventRecordTypes(
  trigger: StoredProcessDefinition["trigger"],
  { triggeringEvents }: Pick<ProcessCatalog, "triggeringEvents">,
): string[] | null {
  if (trigger.kind !== "on_event" || !trigger.when || !("in" in trigger.when)) return null;
  const { field, in: values } = trigger.when;
  if (field !== triggeringEvents[trigger.event]?.recordTypeField) return null;
  return values.flatMap((value) => value ?? []);
}

/** The record's employee fields a step names: its assignee's and fallbacks', or its action's. */
function employeeFieldsOf(
  step: StoredProcessDefinition["steps"][number],
  actions: ActionCatalog,
): string[] {
  if (step.kind === "action") {
    return actions[step.action.name]?.employeeFieldsOf?.(step.action.params) ?? [];
  }
  return fieldsOfRule(step.task.assignee as AssigneeRule);
}

/** The custom person fields a checked step's page assigns to; a built-in one is no custom field. */
function checkedEmployeeFieldsOf(step: CheckedStep, actions: RegisteredActions): string[] {
  if ("action" in step) {
    return actions[step.action.name]?.employeeFieldsOf?.(step.action.params) ?? [];
  }
  return fieldsOfRule(step.assignee as AssigneeRule).filter((field) => field.includes("."));
}

/** The custom fields a checked step's action writes. */
function customFieldsOf(step: CheckedStep, actions: RegisteredActions): string[] {
  if (!("action" in step)) return [];
  return actions[step.action.name]?.customFieldsOf?.(step.action.params) ?? [];
}
