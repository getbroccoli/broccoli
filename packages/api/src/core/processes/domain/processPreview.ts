import { addDays, type CalendarDate, laterOf, weekdayOf } from "@getbroccoli/sdk/dates";

import { type AssigneeCandidates, resolveAssignee, type ResolvedAssignee } from "./assigneeRule";
import { addDayOffset, type IsWorkingDay } from "./dayOffset";
import { doesPayloadMatch, type TriggerEvent } from "./eventTrigger";
import { type ApprovalState, approvalStateOf, withApprovalProgress } from "./processApproval";
import {
  type AfterEntry,
  type ProcessDefinition,
  type ProcessStep,
  type StepAssigneeRule,
  type TaskStep,
  taskStepsOf,
} from "./processDefinition";
import { isEveryStepDone, type RunStep, type SkipReason, type StepStatus } from "./processRun";
import {
  decideWaitingSteps,
  isEntryMet,
  startReadySteps,
  type StepStart,
  waitingRow,
} from "./stepProgress";
import { dateOfStepDay, type StepDayAnchors } from "./stepDay";
import { settleSteps, stepGateOf } from "./stepGate";
import { filled } from "./stepTaskText";

/** The made-up case a preview plays through; nothing in it needs to exist. */
export interface PreviewScenario {
  /** The day an event or form starts the run; a record date trigger works its own day out. */
  day: CalendarDate;
  recordDates: Readonly<Record<string, CalendarDate | null>>;
  /** What the event or the form holds. */
  values: Readonly<Record<string, string | null>>;
  subject: { firstName: string };
  candidates: AssigneeCandidates;
  /**
   * What each step's task is given, one answer per time it starts: null leaves it open. A task that
   * asks for a result stays open without an answer; any other is done.
   */
  answers: Readonly<Record<string, readonly (string | null)[]>>;
}

/** Why a step started: a step that was done, and with which result. */
export interface PreviewCause {
  stepKey: string;
  result: string | null;
}

/** One task the process would give. */
export interface PreviewTask {
  stepKey: string;
  /** 1 the first time, more when the step is repeated. */
  attempt: number;
  title: string;
  description: string | null;
  assignee: ResolvedAssignee;
  /** The rule that found the assignee: the step's own, or the fallback that had someone. */
  assignedBy: StepAssigneeRule;
  startsOn: CalendarDate;
  /** Null when the record has no such date. */
  dueOn: CalendarDate | null;
  /** Nothing for a step that starts with the run. */
  startedBy: PreviewCause[];
  answer: string | null;
  /** Null while it is left open. */
  doneOn: CalendarDate | null;
  /** The day the assignee is reminded of an open task, when the step says so. */
  remindedOn: CalendarDate | null;
}

/** Where a step stands when the preview can go no further. */
export interface PreviewStep {
  stepKey: string;
  status: StepStatus;
  skipReason: SkipReason | null;
  /** What it still waits for. */
  waitsFor: PreviewCause[];
}

/** One person holding several of an approval's decisions. */
export interface RepeatedDecider {
  employeeId: string;
  stepKeys: string[];
}

export interface ProcessPreview {
  /** False when the event's values do not match the trigger, so nothing starts. */
  isStarted: boolean;
  startDay: CalendarDate;
  tasks: PreviewTask[];
  steps: PreviewStep[];
  approval: ApprovalState | null;
  /** People who would decide more than one step of the approval. */
  repeatedDeciders: RepeatedDecider[];
  isFinished: boolean;
}

/**
 * Plays a process through for a made-up case with the rules real runs follow, reading and writing
 * nothing. Tasks count as done on their due date, or the day they start if that is later, and
 * Monday to Friday are the working days.
 */
export function previewProcess(
  definition: ProcessDefinition,
  scenario: PreviewScenario,
): ProcessPreview {
  const startDay = startDayOf(definition, scenario);
  const { trigger, steps, approval } = definition;
  const isStarted = trigger.kind !== "on_event" || doesPayloadMatch(trigger, scenario.values);
  const played = isStarted
    ? play(definition, scenario, startDay)
    : { tasks: [], progress: steps.map(({ key }) => waitingRow(key)) };
  return {
    isStarted,
    startDay,
    tasks: played.tasks,
    steps: played.progress.map((row) => stepOf(definition, row, played.progress)),
    approval: approval ? approvalStateOf(approval, played.progress) : null,
    repeatedDeciders: repeatedDecidersOf(definition, scenario),
    isFinished: isStarted && isEveryStepDone(played.progress),
  };
}

/** The most days a preview plays through before it stops, such as when a check never passes. */
const MAX_DAYS_PLAYED = 200;

function startDayOf({ trigger }: ProcessDefinition, scenario: PreviewScenario): CalendarDate {
  if (trigger.kind !== "on_record_date") return scenario.day;
  const recordDate = scenario.recordDates[trigger.dateField] ?? scenario.day;
  return addDayOffset(recordDate, trigger.offset, isWeekday);
}

function play(
  definition: ProcessDefinition,
  scenario: PreviewScenario,
  startDay: CalendarDate,
): { tasks: PreviewTask[]; progress: RunStep[] } {
  const { steps, approval } = definition;
  const event: TriggerEvent = { id: "preview", type: "preview", payload: scenario.values };
  const known: Omit<StepDayAnchors, "today"> = {
    startDay,
    recordDates: scenario.recordDates,
    isWorkingDay: isWeekday,
  };
  const tasks: PreviewTask[] = [];
  const repeatedBy = new Map<string, PreviewCause[]>();
  let progress = steps.map(({ key }) => waitingRow(key));
  let day: CalendarDate | null = startDay;
  for (let played = 0; day !== null && played < MAX_DAYS_PLAYED; played++) {
    const today: CalendarDate = day;
    const anchors = { ...known, today };
    const started = startReadySteps(
      steps,
      progress,
      ({ task }) => resolveAssignee(task.assignee, scenario.candidates),
      instantOf(today),
      stepGateOf(definition, event, anchors),
    );
    progress = started.progress;
    const standing = withApprovalProgress(progress, approval);
    for (const start of started.starts) {
      const { key } = start.step;
      const causes = repeatedBy.get(key) ?? causesOf(startsAfter(start.step), standing);
      tasks.push(...taskOf(start, { scenario, event, anchors, causes, tasks }));
    }
    const done = openTasksOf(tasks, progress).filter(({ doneOn }) => doneOn === today);
    if (done.length > 0) {
      const answered = withAnswers(progress, done, today);
      progress = settleSteps(definition, answered, instantOf(today));
      for (const step of steps) noteRepeat(repeatedBy, step, answered, progress);
    } else {
      day = nextDay(definition, progress, tasks, anchors);
    }
  }
  return { tasks, progress };
}

/** The task a start gives; none when nobody was found for it. */
function taskOf(
  { step, assignee }: StepStart,
  context: {
    scenario: PreviewScenario;
    event: TriggerEvent;
    anchors: StepDayAnchors;
    causes: PreviewCause[];
    tasks: readonly PreviewTask[];
  },
): PreviewTask[] {
  if (!assignee) return [];
  const { scenario, event, anchors, causes, tasks } = context;
  const { today } = anchors;
  const { title, description, due, resultForm, remindWhenOverdue } = step.task;
  const attempt = tasks.filter(({ stepKey }) => stepKey === step.key).length + 1;
  const given = scenario.answers[step.key]?.[attempt - 1];
  const isDone = resultForm ? Boolean(given) : given !== null;
  const dueOn = dateOfStepDay(due, anchors);
  return [
    {
      stepKey: step.key,
      attempt,
      title: filled(title, scenario.subject, event),
      description: description === null ? null : filled(description, scenario.subject, event),
      assignee,
      assignedBy: matchedRule(step.task.assignee, scenario.candidates),
      startsOn: today,
      dueOn,
      startedBy: causes,
      answer: resultForm ? (given ?? null) : null,
      doneOn: isDone ? laterOf(today, dueOn) : null,
      remindedOn: !isDone && remindWhenOverdue && dueOn ? laterOf(today, addDays(dueOn, 1)) : null,
    },
  ];
}

function matchedRule(rule: StepAssigneeRule, candidates: AssigneeCandidates): StepAssigneeRule {
  const alone = resolveAssignee({ ...rule, otherwise: undefined }, candidates);
  return alone || !rule.otherwise ? rule : matchedRule(rule.otherwise, candidates);
}

function withAnswers(
  progress: readonly RunStep[],
  done: readonly PreviewTask[],
  day: CalendarDate,
): RunStep[] {
  const taskOfStep = new Map(done.map((task) => [task.stepKey, task]));
  return progress.map((row) => {
    const task = taskOfStep.get(row.stepKey);
    if (!task) return row;
    const result = task.answer === null ? null : { code: task.answer, comment: null };
    return { ...row, status: "step_completed", result, finishedAt: instantOf(day) };
  });
}

/** Remembers which done step sent a completed one back to wait, as that step waits again itself. */
function noteRepeat(
  repeatedBy: Map<string, PreviewCause[]>,
  { key, after }: ProcessStep,
  before: readonly RunStep[],
  progress: readonly RunStep[],
): void {
  if (statusOf(before, key) !== "step_completed") return;
  if (statusOf(progress, key) !== "step_waiting_to_start") return;
  const causes = causesOf(
    after.filter(({ again }) => again),
    before,
  );
  if (causes.length > 0) repeatedBy.set(key, causes);
  else repeatedBy.delete(key);
}

/** The next day a task is done or a step's start day comes; null when nothing more happens. */
function nextDay(
  { steps, approval }: ProcessDefinition,
  progress: readonly RunStep[],
  tasks: readonly PreviewTask[],
  anchors: StepDayAnchors,
): CalendarDate | null {
  const held = new Set(decideWaitingSteps(steps, withApprovalProgress(progress, approval)).ready);
  const startDays = steps.flatMap(({ key, startOn }) =>
    startOn && held.has(key) ? [dateOfStepDay(startOn, anchors)] : [],
  );
  const doneDays = openTasksOf(tasks, progress).map(({ doneOn }) => doneOn);
  return (
    [...startDays, ...doneDays].filter((day) => day !== null && day > anchors.today).sort()[0] ??
    null
  );
}

function stepOf(
  { steps, approval }: ProcessDefinition,
  { stepKey, status, skipReason }: RunStep,
  progress: readonly RunStep[],
): PreviewStep {
  const step = steps.find(({ key }) => key === stepKey)!;
  const standing = withApprovalProgress(progress, approval);
  const waitsFor =
    status === "step_waiting_to_start"
      ? startsAfter(step).filter((entry) => !isEntryMet(entry, rowOf(standing, entry.step)))
      : [];
  return { stepKey, status, skipReason, waitsFor: waitsFor.map(causeOf) };
}

function repeatedDecidersOf(
  { steps, approval }: ProcessDefinition,
  { candidates }: PreviewScenario,
): ProcessPreview["repeatedDeciders"] {
  const stepKeysOf = new Map<string, string[]>();
  for (const { key, task } of decidersOf(steps, approval?.steps ?? [])) {
    const employeeId = resolveAssignee(task.assignee, candidates)?.employeeId;
    if (employeeId) stepKeysOf.set(employeeId, [...(stepKeysOf.get(employeeId) ?? []), key]);
  }
  return [...stepKeysOf]
    .filter(([, stepKeys]) => stepKeys.length > 1)
    .map(([employeeId, stepKeys]) => ({ employeeId, stepKeys }));
}

function decidersOf(steps: readonly ProcessStep[], keys: readonly string[]): TaskStep[] {
  return taskStepsOf(steps).filter(({ key }) => keys.includes(key));
}

function causesOf(entries: readonly AfterEntry[], progress: readonly StepRow[]): PreviewCause[] {
  return entries.filter((entry) => isEntryMet(entry, rowOf(progress, entry.step))).map(causeOf);
}

/** The entries that hold a step back, without those that repeat it. */
function startsAfter({ after }: ProcessStep): AfterEntry[] {
  return after.filter(({ again }) => !again);
}

function causeOf({ step, when }: AfterEntry): PreviewCause {
  return { stepKey: step, result: when?.result ?? null };
}

type StepRow = Pick<RunStep, "stepKey" | "status" | "result">;

function rowOf(progress: readonly StepRow[], stepKey: string): StepRow | undefined {
  return progress.find((row) => row.stepKey === stepKey);
}

function statusOf(progress: readonly RunStep[], stepKey: string): StepStatus | undefined {
  return rowOf(progress, stepKey)?.status;
}

/** The tasks not done yet; of a repeated step, only the last one can be open. */
function openTasksOf(tasks: readonly PreviewTask[], progress: readonly RunStep[]): PreviewTask[] {
  return tasks.filter(
    ({ stepKey, attempt }) =>
      statusOf(progress, stepKey) === "step_awaiting_task_completion" &&
      !tasks.some((other) => other.stepKey === stepKey && other.attempt > attempt),
  );
}

function instantOf(day: CalendarDate): Date {
  return new Date(`${day}T00:00:00Z`);
}

const isWeekday: IsWorkingDay = (date) => weekdayOf(date) < 5;
