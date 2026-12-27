import { t } from "@/i18n";

import type {
  AfterEntry,
  Approval,
  DefinitionDraft,
  FormTrigger,
  ResultForm,
  Step,
  StepTask,
  TaskStep,
  Trigger,
} from "./processDefinition";

/** What the builder needs of the catalog to start a trigger off. */
interface TriggerChoices {
  recordTypes: readonly { type: string; dateFields: readonly { name: string }[] }[];
  events: readonly { type: string; recordType: string }[];
}

/** The answer of a decision that approves, which an approval counts. */
export const APPROVED = "approved";
/** The answer of a decision that does not approve. */
export const REJECTED = "rejected";

/** Adds a step after another, or one that starts with the process. */
export function addStep(
  definition: DefinitionDraft,
  afterKey: string | null,
): { definition: DefinitionDraft; key: string } {
  const key = nextKey("step", definition);
  const step: TaskStep = {
    key,
    kind: "task",
    after: afterKey === null ? [] : [{ step: afterKey, when: null }],
    join: "all",
    task: {
      assignee: { kind: "subjects_manager" },
      title: "",
      description: null,
      due: { amount: 0, unit: "calendar_days", from: "step_start" },
      resultForm: null,
      askedBy: null,
    },
  };
  return { definition: { ...definition, steps: [...definition.steps, step] }, key };
}

export function changeStep(definition: DefinitionDraft, changed: Step): DefinitionDraft {
  return {
    ...definition,
    steps: definition.steps.map((step) => (step.key === changed.key ? changed : step)),
  };
}

/** Removes a step; the steps after it wait for what it waited for, so none starts too early. */
export function removeStep(definition: DefinitionDraft, key: string): DefinitionDraft {
  const waitedFor =
    definition.steps.find((step) => step.key === key)?.after.filter(({ again }) => !again) ?? [];
  return {
    ...definition,
    steps: definition.steps
      .filter((step) => step.key !== key)
      .map((step) => ({ ...step, after: withoutStep(step.after, key, waitedFor) })),
    approval: definition.approval && approvalOf(definition.approval, without(definition, key)),
  };
}

/** The approval with these deciding steps; needing as many as there are is needing all of them. */
export function approvalOf(approval: Approval, steps: string[]): Approval | null {
  if (steps.length === 0) return null;
  const needsAll = approval.needed === "all" || approval.needed >= steps.length;
  return { ...approval, steps, needed: needsAll ? "all" : approval.needed };
}

/** Starts another kind of trigger off with the first record type or event that fits. */
export function chooseTrigger(
  definition: DefinitionDraft,
  kind: Trigger["kind"],
  { recordTypes, events }: TriggerChoices,
): DefinitionDraft {
  if (kind === "on_form") {
    const trigger: Trigger = { kind, about: "person_starting", fields: [] };
    return { ...definition, trigger, subject: { recordType: "employee" } };
  }
  if (kind === "on_event") {
    const { type = "", recordType = "employee" } = events[0] ?? {};
    const trigger: Trigger = { kind, event: type, run: "after_commit" };
    return { ...definition, trigger, subject: { recordType } };
  }
  const { type = "employee", dateFields = [] } =
    recordTypes.find((record) => record.dateFields.length > 0) ?? {};
  const trigger: Trigger = {
    kind,
    recordType: type,
    dateField: dateFields[0]?.name ?? "",
    offset: { amount: 0, unit: "calendar_days" },
    maxDaysLate: DEFAULT_DAYS_LATE,
  };
  return { ...definition, trigger, subject: { recordType: type } };
}

export function addFormField(definition: DefinitionDraft, trigger: FormTrigger): FormTrigger {
  const key = nextKey("field", { ...definition, trigger });
  return {
    ...trigger,
    fields: [...trigger.fields, { key, label: "", kind: "text", required: true }],
  };
}

export function addRole(definition: DefinitionDraft): DefinitionDraft {
  const key = nextKey("role", definition);
  return { ...definition, roles: [...definition.roles, { key, name: "", employeeId: "" }] };
}

/** How a step's task is finished: just done, with a decision, or with answers of the admin's own. */
export type AnswerStyle = "none" | "decision" | "own";

export function answerStyleOf({ resultForm }: StepTask): AnswerStyle {
  if (!resultForm) return "none";
  return resultForm.options.some(({ code }) => code === APPROVED) ? "decision" : "own";
}

export function chooseAnswers(
  definition: DefinitionDraft,
  task: StepTask,
  style: AnswerStyle,
): ResultForm | null {
  if (style === answerStyleOf(task)) return task.resultForm;
  if (style === "none") return null;
  const form: ResultForm = { kind: "choice", display: "buttons", options: [] };
  if (style === "own") return addAnswer(definition, addAnswer(definition, form));
  const answers = [
    { code: APPROVED, label: t("processBuilder.answers.approve") },
    { code: REJECTED, label: t("processBuilder.answers.reject") },
  ];
  return { ...form, options: answers.map((answer) => ({ ...answer, commentRequired: false })) };
}

export function addAnswer(definition: DefinitionDraft, form: ResultForm): ResultForm {
  const code = nextKey("answer", { definition, form });
  return { ...form, options: [...form.options, { code, label: "", commentRequired: false }] };
}

function withoutStep(after: AfterEntry[], key: string, waitedFor: AfterEntry[]): AfterEntry[] {
  const left = after.filter((entry) => entry.step !== key);
  const waitsForIt = after.some((entry) => entry.step === key && !entry.again);
  if (!waitsForIt) return left;
  return [...left, ...waitedFor.filter(({ step }) => !left.some((entry) => entry.step === step))];
}

/** How many days late a date still starts the process, such as for a person added after it. */
const DEFAULT_DAYS_LATE = 7;

function without({ approval }: DefinitionDraft, key: string): string[] {
  return approval!.steps.filter((step) => step !== key);
}

/** The next number after the highest the draft names, so what names a removed part never means a new one. */
function nextKey(prefix: string, draft: object): string {
  const said = JSON.stringify(draft).matchAll(new RegExp(`\\b${prefix}_(\\d+)`, "g"));
  const numbers = [...said].map(([, number]) => Number(number));
  return `${prefix}_${Math.max(0, ...numbers) + 1}`;
}
