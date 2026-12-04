import { stateValueAt } from "@broccoli/web-sdk/pages";

import type { CheckedActionStep, CheckedPageStep, CheckedStep } from "./checkManualProcesses";
import { isActionStep } from "./pageSteps";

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
  /**
   * Applies a planned change once its transaction committed: the visits it stored, the subject an
   * action created, and the next page's visit, or the end of the run.
   */
  commit(change: PlannedChange, created: ReadonlyMap<number, string>): CommittedOutcome;
  /** Lets the run take results again after its planned change was not stored. */
  release(change: PlannedChange): void;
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
  | { outcome: "visit_limit_reached" }
  | { outcome: "value_limit_reached" };

export type CommittedOutcome =
  | { outcome: "visit_opened"; visit: OpenVisit }
  | { outcome: "screen_run_ended"; screenRunId: string };

/** A result to store: the visits it adds, the actions to run in order, and the page it leads to. */
export interface PlannedChange {
  screenRunId: string;
  starter: ScreenRunStarter;
  /** Whether the run is stored already; if not, `visits` holds every visit so far. */
  stored: boolean;
  /** The record the run's link named; null without one. */
  linkedSubjectId: string | null;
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
  /** The bytes of record ids the run may still keep once answered, for the ids its actions create. */
  retainedBytesLeft: number;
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

/** Most visits one screen run keeps, bounding the memory of a run someone keeps going back and forth in. */
const MAX_VISITS_PER_SCREEN_RUN = 1000;

/**
 * Most UTF-8 bytes of record ids one screen run's visits keep: about three UUIDs for each of its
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
  return {
    start(starter, steps, subjectId) {
      dropIdle();
      const ids = openByUser.get(starter.userId);
      if (ids && ids.size >= MAX_OPEN_SCREEN_RUNS_PER_USER) {
        const evicted = ids.values().next().value!;
        drop(evicted);
        onEvicted?.(evicted);
      }
      const id = newId();
      const run: ScreenRun = {
        starter,
        linkedSubjectId: subjectId,
        subjectId,
        steps: new Map(steps.map((step) => [step.key, step])),
        visits: [],
        retainedBytes: 0,
        usedAt: 0,
        stored: false,
        planned: false,
      };
      use(id, run);
      return openVisit(id, run, steps[0] as CheckedPageStep);
    },
    giveResult(userId, id, given) {
      dropIdle();
      const run = open.get(id);
      if (run?.starter.userId !== userId) return { outcome: "screen_run_not_found" };
      const visit = openVisitOf(run);
      if (run.planned || given.visit !== visit.number) return { outcome: "visit_not_open" };
      if (!Object.hasOwn(visit.step.next, given.result)) return { outcome: "result_not_offered" };
      const values = valuesOf(visit.step, given.state, canonicalId);
      if (typeof values === "string") return { outcome: "value_refused", value: values };
      const actions = actionsAfter(run, visit.step.next[given.result]!);
      if (!run.stored && actions.steps.length === 0 && actions.next === null) {
        drop(id);
        return { outcome: "screen_run_ended", screenRunId: id };
      }
      const added = actions.steps.length + (actions.next ? 1 : 0);
      if (visit.number + added > MAX_VISITS_PER_SCREEN_RUN)
        return { outcome: "visit_limit_reached" };
      // A run the result ends keeps nothing in memory, so only a run that goes on counts its values.
      const retainedBytes = run.retainedBytes + (actions.next ? bytesOf(values) : 0);
      if (retainedBytes > MAX_RETAINED_VALUE_BYTES) return { outcome: "value_limit_reached" };
      if (!run.stored && actions.steps.length === 0) {
        run.retainedBytes = retainedBytes;
        Object.assign(visit, { result: given.result, values });
        use(id, run);
        return { outcome: "visit_opened", visit: openVisit(id, run, actions.next!) };
      }
      run.planned = true;
      const left = MAX_RETAINED_VALUE_BYTES - retainedBytes;
      const change = plannedChange(id, run, { result: given.result, values, left }, now());
      return { outcome: "change_planned", change };
    },
    commit(change, created) {
      const run = open.get(change.screenRunId);
      // A run dropped meanwhile, as idle or crowded out, keeps what was stored all the same.
      if (!run) return { outcome: "screen_run_ended", screenRunId: change.screenRunId };
      run.planned = false;
      run.stored = true;
      const [answered] = change.visits.slice(-1 - change.actions.length);
      Object.assign(run.visits.at(-1)!, { result: answered!.result, values: answered!.values });
      // A run that goes on keeps the values and the ids its actions created.
      run.retainedBytes += change.next
        ? bytesOf(answered!.values) + bytesOf(Object.fromEntries(created))
        : 0;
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
      if (!change.next) {
        drop(change.screenRunId);
        return { outcome: "screen_run_ended", screenRunId: change.screenRunId };
      }
      use(change.screenRunId, run);
      return {
        outcome: "visit_opened",
        visit: openVisit(change.screenRunId, run, change.next.step),
      };
    },
    release(change) {
      const run = open.get(change.screenRunId);
      if (run) run.planned = false;
    },
    close(userId, id) {
      dropIdle();
      return open.get(id)?.starter.userId === userId && drop(id);
    },
  };
}

/**
 * The value an action reads from a param: a `$step` reference's latest value (null when that step
 * was never visited), the run's subject for `$run`, or the literal itself.
 */
export function resolvedParam(
  param: unknown,
  latestValues: Readonly<Record<string, StepValues>>,
  subjectId: string,
): unknown {
  if (isRecord(param) && Object.keys(param).length === 1) {
    if (param.$run === "subject") return subjectId;
    if (typeof param.$step === "string") {
      const [key, , name] = param.$step.split(".");
      const values = Object.hasOwn(latestValues, key!) ? latestValues[key!]! : {};
      return Object.hasOwn(values, name!) ? values[name!] : null;
    }
  }
  return param;
}

/** The record type a param's `$step` reference reads a list selection of; null for any other param. */
export function selectedRecordTypeOf(
  param: unknown,
  steps: ReadonlyMap<string, CheckedStep>,
): string | null {
  if (!isRecord(param) || typeof param.$step !== "string") return null;
  const [key, , name] = param.$step.split(".");
  const step = steps.get(key!);
  if (!step || isActionStep(step) || !Object.hasOwn(step.values, name!)) return null;
  const value = step.values[name!]!;
  return value.selected ? value.recordType : null;
}

interface ScreenRun {
  starter: ScreenRunStarter;
  linkedSubjectId: string | null;
  /** The link's record, or the first an action created; null for neither. */
  subjectId: string | null;
  steps: ReadonlyMap<string, CheckedStep>;
  /** In order; the last is open. */
  visits: Visit[];
  /** The UTF-8 bytes of the record ids its visits keep. */
  retainedBytes: number;
  usedAt: number;
  stored: boolean;
  /** While a planned change is being stored, the run takes no other result. */
  planned: boolean;
}

interface Visit {
  number: number;
  step: CheckedStep;
  /** Null while the visit is open, and for an action's visit. */
  result: string | null;
  values: StepValues;
  visitedAt: Date;
}

/** The action steps a result runs, in order, and the page step after them; null when the run ends. */
function actionsAfter(
  run: ScreenRun,
  nextKey: string | null,
): { steps: CheckedActionStep[]; next: CheckedPageStep | null } {
  const steps: CheckedActionStep[] = [];
  let key = nextKey;
  // Startup refuses loops of action steps, so this reaches a page step or the end.
  while (key !== null) {
    const step = run.steps.get(key)!;
    if (!isActionStep(step)) return { steps, next: step };
    steps.push(step);
    key = step.next;
  }
  return { steps, next: null };
}

function plannedChange(
  id: string,
  run: ScreenRun,
  { result, values, left }: { result: string; values: StepValues; left: number },
  visitedAt: Date,
): PlannedChange {
  const open = openVisitOf(run);
  const answered = [...run.visits.slice(0, -1), { ...open, result, values }];
  const actions = actionsAfter(run, open.step.next[result]!);
  const actionVisits = actions.steps.map((step, index) => ({
    visit: open.number + 1 + index,
    step,
  }));
  const stored = (run.stored ? answered.slice(-1) : answered).map(toStoredVisit);
  return {
    screenRunId: id,
    starter: run.starter,
    stored: run.stored,
    linkedSubjectId: run.linkedSubjectId,
    subjectId: run.subjectId,
    visits: [
      ...stored,
      ...actionVisits.map(({ visit, step }) => ({
        visit,
        stepKey: step.key,
        result: null,
        values: {},
        visitedAt,
      })),
    ],
    actions: actionVisits,
    next: actions.next && {
      visit: open.number + 1 + actions.steps.length,
      step: actions.next,
    },
    latestValues: Object.fromEntries(answered.map(({ step, values }) => [step.key, values])),
    steps: run.steps,
    retainedBytesLeft: left,
  };
}

/** The run's open visit, the last: a page step's, as action steps never stay open. */
function openVisitOf(run: ScreenRun): Visit & { step: CheckedPageStep } {
  return run.visits.at(-1) as Visit & { step: CheckedPageStep };
}

function toStoredVisit({ number, step, result, values, visitedAt }: Visit): StoredVisit {
  return { visit: number, stepKey: step.key, result, values, visitedAt };
}

/** Each visited step's values come from its latest visit, as later visits overwrite earlier ones. */
function stateOf({ subjectId, starter, visits }: ScreenRun): PageState {
  // Entries, not assignments, so a step keyed `__proto__` stays an own property.
  const steps = Object.fromEntries(visits.map(({ step, values }) => [step.key, { values }]));
  return { run: { subject: subjectId }, me: starter.employeeId, steps };
}

/**
 * The step's values read from the page state, each a record id in its stored form or null when
 * empty; or the name of the first value that is not an id of its record type.
 */
function valuesOf(
  step: CheckedPageStep,
  state: unknown,
  canonicalId: ScreenRunsDependencies["canonicalId"],
): StepValues | string {
  // Entries, not assignments, so a value named `__proto__` stays an own property.
  const values: [string, string | null][] = [];
  for (const [name, { path, recordType }] of Object.entries(step.values)) {
    const value = stateValueAt(state, path);
    if (value === undefined || value === null) {
      values.push([name, null]);
      continue;
    }
    const id = typeof value === "string" ? canonicalId(recordType, value) : null;
    if (id === null) return name;
    values.push([name, id]);
  }
  return Object.fromEntries(values);
}

/** The UTF-8 bytes of the record ids among these values, as a run's retained budget counts them. */
export function bytesOf(values: StepValues): number {
  return Object.values(values).reduce((sum, id) => sum + (id ? Buffer.byteLength(id) : 0), 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
