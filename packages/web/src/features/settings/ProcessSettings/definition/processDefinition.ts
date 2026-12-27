/**
 * A process definition as the builder edits it: the server's definition, with what is not chosen
 * yet left empty. The server decides whether it can be published.
 */
export interface DefinitionDraft {
  subject?: { recordType: string };
  roles: ProcessRole[];
  trigger: Trigger | null;
  steps: Step[];
  outcome: unknown;
  approval: Approval | null;
}

/** A named responsibility and the person who holds it now. */
export interface ProcessRole {
  key: string;
  name: string;
  employeeId: string;
}

export type Trigger = FormTrigger | DateTrigger | EventTrigger;

export interface FormTrigger {
  kind: "on_form";
  about: "person_starting" | "chosen_person";
  fields: FormField[];
}

export interface FormField {
  key: string;
  label: string;
  kind: "text" | "date" | "choice";
  required: boolean;
  options?: string[];
}

export interface DateTrigger {
  kind: "on_record_date";
  recordType: string;
  dateField: string;
  offset: DayOffset;
  maxDaysLate: number;
}

export interface EventTrigger {
  kind: "on_event";
  event: string;
  when?: Clause[];
  run: string;
  faultMode?: string;
}

/** One condition on what the form or the event holds. */
export interface Clause {
  field: string;
  in?: (string | null)[];
  notIn?: (string | null)[];
  withinDays?: number;
}

export interface DayOffset {
  /** Negative for days before. */
  amount: number;
  unit: "calendar_days" | "business_days";
}

/** What a day is counted from; left out for the day the process starts. */
export type DayAnchor = "process_start" | "step_start" | { recordDate: string };

export type StepDay = DayOffset & { from?: DayAnchor };

export type Step = TaskStep | ActionStep;

interface StepBase {
  key: string;
  after: AfterEntry[];
  join: "all" | "any";
  onlyWhen?: Clause[];
  startOn?: StepDay;
}

export interface TaskStep extends StepBase {
  kind: "task";
  task: StepTask;
}

/** Work Broccoli does itself; only built-in processes have it. */
export interface ActionStep extends StepBase {
  kind: "action";
  action: { name: string };
}

export interface StepTask {
  assignee: AssigneeRule;
  title: string;
  description: string | null;
  due: StepDay;
  remindWhenOverdue?: boolean;
  resultForm: ResultForm | null;
  askedBy: unknown;
}

export interface ResultForm {
  kind: "choice";
  display: "buttons" | "choices";
  options: AnswerOption[];
}

export interface AnswerOption {
  code: string;
  label: string;
  commentRequired: boolean;
}

/** A step this one waits for, or with `again` one that has it done over. */
export interface AfterEntry {
  step: string;
  when: { result: string } | null;
  again?: true;
}

export interface AssigneeRule {
  kind: "subject" | "subjects_manager" | "workspace_owner" | "record_employee" | "process_role";
  field?: string;
  role?: string;
  /** Who gets the task when the rule finds nobody. */
  otherwise?: AssigneeRule;
}

/** How a step names the approval as a whole, to wait for what it comes to. */
export const APPROVAL_STEP = "$approval";

export interface Approval {
  steps: string[];
  needed: "all" | number;
  approvedBy: string;
}

/** A definition the server sent, with its short forms written out. */
export function readDefinition(definitionJson: unknown): DefinitionDraft {
  const stored = definitionJson as StoredDefinition;
  return {
    ...stored,
    roles: stored.roles ?? [],
    trigger: stored.trigger ? readTrigger(stored.trigger) : null,
    steps: stored.steps.map(readStep),
    outcome: stored.outcome ?? null,
    approval: stored.approval ?? null,
  };
}

type StoredDefinition = Partial<Omit<DefinitionDraft, "steps" | "trigger">> & {
  trigger: FormTrigger | DateTrigger | StoredEventTrigger | null;
  steps: StoredStep[];
};
type StoredEventTrigger = Omit<EventTrigger, "when"> & { when?: Clause | Clause[] };
type StoredStep = Step & { after?: (AfterEntry | string)[]; join?: Step["join"] };

function readTrigger(trigger: NonNullable<StoredDefinition["trigger"]>): Trigger {
  if (trigger.kind !== "on_event") return trigger;
  const { when, ...event } = trigger;
  return when ? { ...event, when: Array.isArray(when) ? when : [when] } : event;
}

function readStep({ after = [], join = "all", ...step }: StoredStep): Step {
  const entries = after.map((entry) =>
    typeof entry === "string" ? { step: entry, when: null } : entry,
  );
  return { ...step, after: entries, join };
}
