import type { CheckedActionStep, CheckedPageStep, CheckedStep } from "./checkManualProcesses";
import { missingFormValue } from "./actionParams";
import { actionVisitBytesOf, bytesOf, valuesOf } from "./pageValues";
import { actionsAfter, openVisitOf, plannedChange } from "./plannedChange";

/**
 * The screen runs people have open, in this process's memory. A run is stored only once a result
 * leads to an action step: that result and every later one come back as a planned change, which
 * the caller stores and runs in a transaction before it commits or releases it here.
 */
export interface ScreenRuns {
  /**
   * Opens a screen run of the steps for the starter at a first visit of the first step; beyond 20
   * open runs, the user's least recently used one is dropped.
   */
  start(
    starter: ScreenRunStarter,
    steps: readonly CheckedStep[],
    subjectId: string | null,
  ): OpenVisit;
  /**
   * Gives the open visit of the user's run a result with the values the page state holds. A result
   * that changes nothing on a run not stored yet opens a visit of the step it leads to, or ends the
   * run on a terminal result; any other comes back as a planned change, and the run takes no other
   * result until it is committed or released. A refused result leaves the run as it was.
   */
  giveResult(userId: string, id: string, given: GivenResult): ResultOutcome;
  /** The open visit of the user's run in memory; null when it is gone, idle for a day, someone else's or saving. */
  currentVisit(userId: string, id: string): OpenVisit | null;
  /**
   * Opens a stored run again in memory at its open visit, the last of `run.visits`, as `start`
   * opens a new one; it replaces the user's run of the same id.
   */
  resume(id: string, run: ScreenRun): OpenVisit;
  /**
   * Applies a planned change once its transaction committed: the visits it stored, the subject an
   * action created, and the next page's visit, or the end of the run. A next page with an assignee
   * went to them as a task, which ends the screen run.
   */
  commit(change: PlannedChange, created: ReadonlyMap<number, string>): CommittedOutcome;
  /** Lets the run take results again after its planned change was not stored. */
  release(change: PlannedChange): void;
  /**
   * Starts closing the user's screen run: one never stored, with no change on its way, is dropped
   * at once ("closed"); any other is held, taking no result and no other close, while its close
   * cancels what was stored ("held"). "not_found" when it is gone, idle for a day, someone else's,
   * or already closing.
   */
  holdForClose(userId: string, id: string): "closed" | "held" | "not_found";
  /** Lets the run take results again after the close holding it failed. */
  releaseClose(id: string): void;
  /** Drops the user's screen run; false when it is gone, idle for a day, or someone else's. */
  close(userId: string, id: string): boolean;
}

/** Who opens a screen run: their user, and the employee `/me` names on its pages. */
export interface ScreenRunStarter {
  userId: string;
  employeeId: string | null;
}

/** A run's open visit: its number from 1, its step, and the state its page starts with. */
export interface OpenVisit {
  screenRunId: string;
  number: number;
  step: CheckedPageStep;
  state: PageState;
}

/** The page's state at a visit: the run's subject record id, the viewer's employee id, and each visited step's latest values. */
export interface PageState {
  run: { subject: string | null };
  me: string | null;
  steps: Record<string, { values: StepValues }>;
}

/** A step's values by name: record ids, null when empty. */
export type StepValues = Record<string, string | null>;

/** A result for a visit, with the page's state when it was given. */
export interface GivenResult {
  visit: number;
  result: string;
  state: unknown;
}

export type ResultOutcome =
  | CommittedOutcome
  | { outcome: "change_planned"; change: PlannedChange }
  | { outcome: "screen_run_not_found" }
  | { outcome: "visit_not_open" }
  | { outcome: "result_not_offered" }
  | { outcome: "value_refused"; value: string }
  | { outcome: "value_missing"; value: string }
  | { outcome: "visit_limit_reached" }
  | { outcome: "value_limit_reached" }
  | { outcome: "save_limit_reached" };

export type CommittedOutcome =
  | { outcome: "visit_opened"; visit: OpenVisit }
  | { outcome: "screen_run_ended"; screenRunId: string };

/** What a result for a run's open visit does: refused, a move in memory, or a change to store. */
export type PlannedResult =
  | Exclude<
      ResultOutcome,
      {
        outcome:
          | "visit_opened"
          | "screen_run_ended"
          | "screen_run_not_found"
          | "visit_not_open"
          | "save_limit_reached";
      }
    >
  | { outcome: "ends_unstored" }
  | { outcome: "moves_unstored"; values: StepValues; retainedBytes: number; next: CheckedPageStep };

/** A result to store: the visits it adds, the actions to run in order, and the page it leads to. */
export interface PlannedChange {
  screenRunId: string;
  starter: ScreenRunStarter;
  /** Whether the run is stored already; if not, `visits` holds every visit so far. */
  stored: boolean;
  /** The link's record, or the first an action created; null for neither. */
  subjectId: string | null;
  /** The visits to store, in order: those so far or only the answered one, then its actions'. */
  visits: StoredVisit[];
  actions: { visit: number; step: CheckedActionStep }[];
  /** The page step the result leads to after its actions, with its visit number; null when the run ends. */
  next: { visit: number; step: CheckedPageStep } | null;
  /** Each visited step's latest values, the answered visit's included, as the actions read them. */
  latestValues: Record<string, StepValues>;
  /** Every step of the run, by key, so a reference finds what its value holds. */
  steps: ReadonlyMap<string, CheckedStep>;
  /** The bytes the run may still keep once answered, for the records its actions create. */
  retainedBytesLeft: number;
  /** The page task the result answers, which the change marks done; null for the starter's own screen. */
  answeredTaskId: string | null;
}

/** A visit as stored: an answered page visit, an action visit, or the open page visit. */
export interface StoredVisit {
  visit: number;
  stepKey: string;
  result: string | null;
  values: StepValues;
  visitedAt: Date;
}

export interface ScreenRunsDependencies {
  now: () => Date;
  newId: () => string;
  /** A record id in its type's stored form; null when the type refuses it. */
  canonicalId: (recordType: string, id: string) => string | null;
  /** Told when a person's 21st run crowds out one of theirs, which may be stored. */
  onEvicted?: (screenRunId: string) => void;
}

/** How long a screen run may stay idle before it is dropped. */
const SCREEN_RUN_IDLE_LIMIT_MS = 24 * 60 * 60 * 1000;

/** Most screen runs one user keeps open, as one per open tab; more go least recently used first, bounding the memory. */
const MAX_OPEN_SCREEN_RUNS_PER_USER = 20;

/** Most changes one user has being stored at once, counted past their runs' close, as each holds its plan in memory. */
const MAX_PENDING_SAVES_PER_USER = MAX_OPEN_SCREEN_RUNS_PER_USER;

/** Most visits one screen run keeps, bounding the memory of a run someone keeps going back and forth in. */
const MAX_VISITS_PER_SCREEN_RUN = 1000;

/**
 * Most UTF-8 bytes one screen run's visits keep as JSON: about two named UUIDs for each of its
 * 1,000 visits, as a record type may accept ids of any length.
 */
const MAX_RETAINED_VALUE_BYTES = 128 * 1024;

/** Screen runs, each dropped once closed, ended, idle for a day or crowded out, so leaving a page never needs a close. */
export function createScreenRuns({
  now,
  newId,
  canonicalId,
  onEvicted,
}: ScreenRunsDependencies): ScreenRuns {
  // In order of last use: the idle ones come first.
  const open = new Map<string, ScreenRun>();
  const openByUser = new Map<string, Set<string>>();
  const pendingByUser = new Map<string, number>();
  const settle = ({ starter: { userId } }: PlannedChange) => {
    const left = pendingByUser.get(userId)! - 1;
    if (left === 0) pendingByUser.delete(userId);
    else pendingByUser.set(userId, left);
  };
  const drop = (id: string) => {
    const run = open.get(id);
    if (!run) return false;
    open.delete(id);
    const ids = openByUser.get(run.starter.userId)!;
    ids.delete(id);
    if (ids.size === 0) openByUser.delete(run.starter.userId);
    return true;
  };
  const dropIdle = () => {
    const time = now().getTime();
    for (const [id, { usedAt }] of open) {
      if (time - usedAt < SCREEN_RUN_IDLE_LIMIT_MS) return;
      drop(id);
    }
  };
  const use = (id: string, run: ScreenRun) => {
    run.usedAt = now().getTime();
    open.delete(id);
    open.set(id, run);
    const ids = openByUser.get(run.starter.userId) ?? new Set<string>();
    ids.delete(id);
    openByUser.set(run.starter.userId, ids.add(id));
  };
  const openVisit = (id: string, run: ScreenRun, step: CheckedPageStep): OpenVisit => {
    const state = stateOf(run);
    const number = run.visits.length + 1;
    run.visits.push({ number, step, result: null, values: {}, visitedAt: now() });
    return { screenRunId: id, number, step, state };
  };
  // Beyond 20 open runs, the user's least recently used one goes.
  const admit = ({ userId }: ScreenRunStarter, id: string) => {
    dropIdle();
    drop(id);
    const ids = openByUser.get(userId);
    if (ids && ids.size >= MAX_OPEN_SCREEN_RUNS_PER_USER) {
      const evicted = ids.values().next().value!;
      const { stored, planned } = open.get(evicted)!;
      drop(evicted);
      // One never stored, with no change on its way, has nothing to cancel.
      if (stored || planned) onEvicted?.(evicted);
    }
  };
  return {
    start(starter, steps, subjectId) {
      const id = newId();
      admit(starter, id);
      const run = newScreenRun(starter, steps, subjectId, [], false);
      use(id, run);
      return openVisit(id, run, steps[0] as CheckedPageStep);
    },
    resume(id, run) {
      admit(run.starter, id);
      const last = run.visits.pop()!;
      use(id, run);
      return openVisit(id, run, last.step as CheckedPageStep);
    },
    currentVisit(userId, id) {
      dropIdle();
      const run = open.get(id);
      if (run?.starter.userId !== userId || run.planned || run.closing) return null;
      use(id, run);
      const visit = openVisitOf(run);
      return {
        screenRunId: id,
        number: visit.number,
        step: visit.step,
        state: currentPageState(run),
      };
    },
    giveResult(userId, id, given) {
      dropIdle();
      const run = open.get(id);
      if (run?.starter.userId !== userId) return { outcome: "screen_run_not_found" };
      const visit = openVisitOf(run);
      if (run.planned || run.closing || given.visit !== visit.number)
        return { outcome: "visit_not_open" };
      const planned = planResult(id, run, given, canonicalId, now());
      if (planned.outcome === "ends_unstored") {
        drop(id);
        return { outcome: "screen_run_ended", screenRunId: id };
      }
      if (planned.outcome === "moves_unstored") {
        run.retainedBytes = planned.retainedBytes;
        Object.assign(visit, { result: given.result, values: planned.values });
        use(id, run);
        return { outcome: "visit_opened", visit: openVisit(id, run, planned.next) };
      }
      if (planned.outcome !== "change_planned") return planned;
      const pending = pendingByUser.get(userId) ?? 0;
      if (pending >= MAX_PENDING_SAVES_PER_USER) return { outcome: "save_limit_reached" };
      pendingByUser.set(userId, pending + 1);
      run.planned = true;
      return planned;
    },
    commit(change, created) {
      settle(change);
      const run = open.get(change.screenRunId);
      // A run dropped meanwhile, as idle or crowded out, keeps what was stored all the same.
      if (!run || !change.next || change.next.step.assignee) {
        drop(change.screenRunId);
        return { outcome: "screen_run_ended", screenRunId: change.screenRunId };
      }
      run.planned = false;
      run.stored = true;
      const [answered] = change.visits.slice(-1 - change.actions.length);
      Object.assign(run.visits.at(-1)!, { result: answered!.result, values: answered!.values });
      run.retainedBytes += bytesOf(answered!.values) + actionVisitBytesOf(change.actions, created);
      for (const { visit, step } of change.actions) {
        const recordId = created.get(visit);
        if (recordId && run.subjectId === null) run.subjectId = recordId;
        // An action step shows no page; its visit only carries what it created to later steps.
        run.visits.push({
          number: visit,
          step,
          result: null,
          values: recordId ? { recordId } : {},
          visitedAt: now(),
        });
      }
      use(change.screenRunId, run);
      return {
        outcome: "visit_opened",
        visit: openVisit(change.screenRunId, run, change.next.step),
      };
    },
    release(change) {
      settle(change);
      const run = open.get(change.screenRunId);
      if (run) run.planned = false;
    },
    holdForClose(userId, id) {
      dropIdle();
      const run = open.get(id);
      if (run?.starter.userId !== userId || run.closing) return "not_found";
      if (!run.stored && !run.planned) {
        drop(id);
        return "closed";
      }
      run.closing = true;
      return "held";
    },
    releaseClose(id) {
      const run = open.get(id);
      if (run) run.closing = false;
    },
    close(userId, id) {
      dropIdle();
      return open.get(id)?.starter.userId === userId && drop(id);
    },
  };
}

export interface ScreenRun {
  starter: ScreenRunStarter;
  /** The link's record, or the first an action created; null for neither. */
  subjectId: string | null;
  steps: ReadonlyMap<string, CheckedStep>;
  /** In order; the last is open. */
  visits: Visit[];
  /** The UTF-8 bytes of its visits' values as JSON, as `bytesOf` counts them. */
  retainedBytes: number;
  usedAt: number;
  stored: boolean;
  /** While a planned change is being stored, the run takes no other result. */
  planned: boolean;
  /** While its close cancels what was stored, the run takes no result. */
  closing: boolean;
}

export interface Visit {
  number: number;
  step: CheckedStep;
  /** Null while the visit is open, and for an action's visit. */
  result: string | null;
  values: StepValues;
  visitedAt: Date;
}

/**
 * What a result for the run's open visit does: a refusal; for a run not stored, ending it or
 * moving on in memory; else the change to store, as every result of a stored run is, and one
 * leading through actions or to a page another person sees as a task.
 */
export function planResult(
  id: string,
  run: ScreenRun,
  given: GivenResult,
  canonicalId: ScreenRunsDependencies["canonicalId"],
  at: Date,
): PlannedResult {
  const visit = openVisitOf(run);
  if (!Object.hasOwn(visit.step.next, given.result)) return { outcome: "result_not_offered" };
  const actions = actionsAfter(run, visit.step.next[given.result]!);
  const saving = actions.steps.length > 0 || actions.next?.assignee != null;
  const read = valuesOf(visit.step, given.state, canonicalId, saving);
  if ("refused" in read) return read.refused;
  const { values } = read;
  if (!run.stored && !saving && actions.next === null) return { outcome: "ends_unstored" };
  const added = actions.steps.length + (actions.next ? 1 : 0);
  if (visit.number + added > MAX_VISITS_PER_SCREEN_RUN) return { outcome: "visit_limit_reached" };
  // Counted whether the run goes on or ends: its stored visits keep the values either way.
  const retainedBytes = run.retainedBytes + bytesOf(values);
  if (retainedBytes > MAX_RETAINED_VALUE_BYTES) return { outcome: "value_limit_reached" };
  if (!run.stored && !saving) {
    return { outcome: "moves_unstored", values, retainedBytes, next: actions.next! };
  }
  const left = MAX_RETAINED_VALUE_BYTES - retainedBytes;
  const change = plannedChange(id, run, { result: given.result, values, left, actions }, at);
  const missing = missingFormValue(actions.steps, change.latestValues, run.steps);
  if (missing !== null) return { outcome: "value_missing", value: missing };
  return { outcome: "change_planned", change };
}

/**
 * A screen run of these steps: a new one without visits, or a stored one with its visits so far,
 * the open one last.
 */
export function newScreenRun(
  starter: ScreenRunStarter,
  steps: readonly CheckedStep[] | ReadonlyMap<string, CheckedStep>,
  subjectId: string | null,
  visits: Visit[],
  stored: boolean,
): ScreenRun {
  return {
    starter,
    subjectId,
    steps:
      steps instanceof Map
        ? steps
        : new Map((steps as CheckedStep[]).map((step) => [step.key, step])),
    visits,
    retainedBytes: visits.reduce((sum, { values }) => sum + bytesOf(values), 0),
    usedAt: 0,
    stored,
    planned: false,
    closing: false,
  };
}

/**
 * The change that starts a run on a page another person sees as a task: the run stored with only
 * that page's visit open.
 */
export function handOffAtStart(
  id: string,
  starter: ScreenRunStarter,
  steps: readonly CheckedStep[],
  subjectId: string | null,
): PlannedChange {
  return {
    screenRunId: id,
    starter,
    stored: false,
    subjectId,
    visits: [],
    actions: [],
    next: { visit: 1, step: steps[0] as CheckedPageStep },
    latestValues: {},
    steps: new Map(steps.map((step) => [step.key, step])),
    retainedBytesLeft: MAX_RETAINED_VALUE_BYTES,
    answeredTaskId: null,
  };
}

/** The state the run's open visit's page starts with, from the visits before it. */
export function currentPageState(run: ScreenRun): PageState {
  return stateOf({ ...run, visits: run.visits.slice(0, -1) });
}

/** Each visited step's values come from its latest visit, as later visits overwrite earlier ones. */
function stateOf({ subjectId, starter, visits }: ScreenRun): PageState {
  // Entries, not assignments, so a step keyed `__proto__` stays an own property.
  const steps = Object.fromEntries(visits.map(({ step, values }) => [step.key, { values }]));
  return { run: { subject: subjectId }, me: starter.employeeId, steps };
}
