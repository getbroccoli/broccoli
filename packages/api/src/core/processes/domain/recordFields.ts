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
 * The record fields a stored definition names: the date fields its trigger and steps count from, and the employee fields of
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
    dateFields: dateFieldsOf(trigger, steps),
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
    employeeFields: [...new Set(steps.flatMap((step) => customEmployeeFieldsOf(step, actions)))],
    customFields: [...new Set(steps.flatMap((step) => customFieldsOf(step, actions)))],
  }));
}

/**
 * The employee fields an assignee, fallbacks included, or action names that one of its record types
 * does not list; a process from an event knows its record types only when its `when` lists them.
 */
export function unlistedEmployeeFields(
  { subject, trigger, steps }: ProcessDefinition,
  catalog: ProcessCatalog,
): { field: string; message: string }[] {
  const types =
    subject.recordType === FROM_EVENT ? eventRecordTypes(trigger, catalog) : [subject.recordType];
  const named = new Set(steps.flatMap((step) => employeeFieldsOf(step, catalog.actions)));
  return [...named].flatMap((field) => {
    if (!types) {
      const message = `A process on its event's record cannot name employee field ${field}.`;
      return [{ field, message }];
    }
    const unlisted = types.find(
      (type) => !catalog.recordTypes[type]?.employeeFields?.includes(field),
    );
    if (unlisted === undefined) return [];
    return [{ field, message: `Record type ${unlisted} has no employee field ${field}.` }];
  });
}

/** The record's date fields the trigger and the steps' days count from. */
function dateFieldsOf(
  trigger: StoredProcessDefinition["trigger"],
  steps: StoredProcessDefinition["steps"],
): string[] {
  const triggering = trigger.kind === "on_record_date" ? [trigger.dateField] : [];
  const days = steps.flatMap((step) => [
    step.startOn,
    ...(step.kind === "task" ? [step.task.due] : []),
  ]);
  return [
    ...new Set([
      ...triggering,
      ...days.flatMap((day) => (typeof day?.from === "object" ? [day.from.recordDate] : [])),
    ]),
  ];
}

/** The record types an event trigger's `when` limits its records to; null when it does not. */
function eventRecordTypes(
  trigger: StoredProcessDefinition["trigger"],
  { triggeringEvents }: Pick<ProcessCatalog, "triggeringEvents">,
): string[] | null {
  if (trigger.kind !== "on_event") return null;
  const typeField = triggeringEvents[trigger.event]?.recordTypeField;
  for (const clause of [trigger.when ?? []].flat()) {
    if ("in" in clause && clause.field === typeField)
      return clause.in.flatMap((type) => type ?? []);
  }
  return null;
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
function customEmployeeFieldsOf(step: CheckedStep, actions: RegisteredActions): string[] {
  if ("action" in step) {
    return actions[step.action.name]?.employeeFieldsOf?.(step.action.params) ?? [];
  }
  // A page without an assignee goes to whoever runs the process.
  if (!step.assignee) return [];
  return fieldsOfRule(step.assignee).filter((field) => field.includes("."));
}

/** The custom fields a checked step's action writes. */
function customFieldsOf(step: CheckedStep, actions: RegisteredActions): string[] {
  if (!("action" in step)) return [];
  return actions[step.action.name]?.customFieldsOf?.(step.action.params) ?? [];
}
