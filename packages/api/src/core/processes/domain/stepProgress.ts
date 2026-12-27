import type { ResolvedAssignee } from "./assigneeRule";
import { type ApprovalRule, closeDecidedApproval, withApprovalProgress } from "./processApproval";
import {
  type ActionStep,
  type AfterEntry,
  type ProcessStep,
  type StepBase,
  type StepJoin,
  type TaskStep,
  taskStepsOf,
} from "./processDefinition";
import type { RunStep, SkipReason } from "./processRun";

/**
 * What the waiting steps can do now, each list in the definition's order: start, as their join
 * allows and their start day has come; or never start, because the steps they wait for went another
 * way.
 */
export function decideWaitingSteps<Step extends StepBase>(
  steps: readonly Step[],
  progress: readonly Pick<RunStep, "stepKey" | "status" | "result">[],
  hasDayCome: (step: Step) => boolean = () => true,
): { ready: string[]; notReached: string[] } {
  const rowOf = new Map(progress.map((row) => [row.stepKey, row]));
  const ready: string[] = [];
  const notReached: string[] = [];
  for (const step of steps) {
    const { key, after, join } = step;
    if (rowOf.get(key)?.status !== "step_waiting_to_start") continue;
    const states = after
      .filter(({ again }) => !again)
      .map((entry) => entryState(entry, rowOf.get(entry.step)));
    if (canStart(join, states)) {
      if (hasDayCome(step)) ready.push(key);
    } else if (cannotEverStart(join, states)) notReached.push(key);
  }
  return { ready, notReached };
}

/**
 * What holds a ready step back: a start day still to come, a condition that skips it, or an
 * approval it follows or decides.
 */
export interface StepGate {
  approval?: ApprovalRule | null;
  hasDayCome: (step: ProcessStep) => boolean;
  isWanted: (step: ProcessStep) => boolean;
}

/** A step that starts now, and who gets its task; null skips it for want of anyone. */
export interface StepStart {
  step: TaskStep;
  assignee: ResolvedAssignee | null;
}

/**
 * Starts the ready steps among `progress` and marks the not reached, again while that decides more;
 * an action step completes at once, as the caller runs its action in this transaction. Returns, in
 * order, the task steps started (task ids still null), the action steps completed, and the progress.
 */
export function startReadySteps(
  steps: readonly ProcessStep[],
  progress: readonly RunStep[],
  assigneeOf: (step: TaskStep) => ResolvedAssignee | null,
  now: Date,
  gate: StepGate = { hasDayCome: () => true, isWanted: () => true },
): { starts: StepStart[]; completedActions: ActionStep[]; progress: RunStep[] } {
  const starts: StepStart[] = [];
  const completedActions: ActionStep[] = [];
  let current = [...progress];
  const decide = () =>
    decideWaitingSteps(steps, withApprovalProgress(current, gate.approval), gate.hasDayCome);
  for (
    let decided = decide();
    decided.ready.length + decided.notReached.length > 0;
    decided = decide()
  ) {
    const { ready, notReached } = decided;
    const readySteps = steps.filter((step) => ready.includes(step.key) && gate.isWanted(step));
    const wanted = new Set(readySteps.map(({ key }) => key));
    const started = taskStepsOf(readySteps).map((step) => ({ step, assignee: assigneeOf(step) }));
    starts.push(...started);
    completedActions.push(...readySteps.flatMap((step) => (step.kind === "action" ? [step] : [])));
    current = current.map((row) => {
      const start = started.find(({ step }) => step.key === row.stepKey);
      if (start) return startedRow(row, start.assignee, now);
      if (wanted.has(row.stepKey)) return { ...row, status: "step_completed", finishedAt: now };
      if (ready.includes(row.stepKey)) return skippedRow(row, "condition_not_met", now);
      return notReached.includes(row.stepKey)
        ? { ...row, status: "step_not_reached", finishedAt: now }
        : row;
    });
    // A decider skipped for want of anyone can decide the approval, closing one already started.
    current = closeDecidedApproval(gate.approval, current, now);
  }
  const closed = new Set(
    current.flatMap(({ stepKey, skipReason }) =>
      skipReason === "approval_already_decided" ? [stepKey] : [],
    ),
  );
  return {
    starts: starts.filter(({ step }) => !closed.has(step.key)),
    completedActions,
    progress: current,
  };
}

/** A step row waiting for its turn to start. */
export function waitingRow(stepKey: string): RunStep {
  return {
    runId: "",
    stepKey,
    status: "step_waiting_to_start",
    taskId: null,
    assigneeNote: null,
    skipReason: null,
    finishedAt: null,
    result: null,
  };
}

function startedRow(row: RunStep, assignee: ResolvedAssignee | null, now: Date): RunStep {
  return assignee
    ? { ...row, status: "step_awaiting_task_completion", assigneeNote: assignee.note }
    : skippedRow(row, "no_assignee_for_step", now);
}

function skippedRow(row: RunStep, skipReason: SkipReason, now: Date): RunStep {
  return { ...row, status: "step_skipped", skipReason, finishedAt: now };
}

type EntryState = "met" | "pending" | "impossible";

/** Whether the step an entry names is done, with the entry's result if it asks for one. */
export function isEntryMet(
  entry: AfterEntry,
  row: Pick<RunStep, "status" | "result"> | undefined,
): boolean {
  return isMet(entryState(entry, row));
}

/** Whether the step an entry names lets it start, may still, or never will. */
function entryState(
  { when }: AfterEntry,
  row: Pick<RunStep, "status" | "result"> | undefined,
): EntryState {
  switch (row?.status) {
    case "step_completed":
      return !when || row.result?.code === when.result ? "met" : "impossible";
    case "step_skipped":
      // A skipped step counts as done, but nobody gave it a result.
      return when ? "impossible" : "met";
    case "step_not_reached":
    case "step_cancelled":
      return "impossible";
    default:
      return "pending";
  }
}

/** `all`: every entry is met; `any`: one is; a step waiting for nothing can always start. */
function canStart(join: StepJoin, states: readonly EntryState[]): boolean {
  if (states.length === 0) return true;
  return join === "all" ? states.every(isMet) : states.some(isMet);
}

/** `all`: one entry is impossible; `any`: every one is. */
function cannotEverStart(join: StepJoin, states: readonly EntryState[]): boolean {
  return join === "all" ? states.some(isImpossible) : states.every(isImpossible);
}

function isMet(state: EntryState): boolean {
  return state === "met";
}

function isImpossible(state: EntryState): boolean {
  return state === "impossible";
}
