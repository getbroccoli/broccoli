import { stateValueAt } from "@broccoli/web-sdk/pages";

import type { CheckedPageStep } from "./checkManualProcesses";

/** The screen runs people have open, in this process's memory and never stored. */
export interface ScreenRuns {
  /**
   * Opens a screen run of the steps for the starter at a first visit of the first step; beyond 20
   * open runs, the user's least recently used one is dropped.
   */
  start(
    starter: ScreenRunStarter,
    steps: readonly CheckedPageStep[],
    subjectId: string | null,
  ): OpenVisit;
  /**
   * Gives the open visit of the user's run a result with the values the page state holds, and opens
   * a visit of the step it leads to, or ends the run on a terminal result. A refused result leaves
   * the run as it was.
   */
  giveResult(userId: string, id: string, given: GivenResult): ResultOutcome;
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
  steps: Record<string, { values: Record<string, string | null> }>;
}

/** A result for a visit, with the page's state when it was given. */
export interface GivenResult {
  visit: number;
  result: string;
  state: unknown;
}

export type ResultOutcome =
  | { outcome: "visit_opened"; visit: OpenVisit }
  | { outcome: "screen_run_ended"; screenRunId: string }
  | { outcome: "screen_run_not_found" }
  | { outcome: "visit_not_open" }
  | { outcome: "result_not_offered" }
  | { outcome: "value_refused"; value: string }
  | { outcome: "visit_limit_reached" }
  | { outcome: "value_limit_reached" };

export interface ScreenRunsDependencies {
  now: () => Date;
  newId: () => string;
  /** A record id in its type's stored form; null when the type refuses it. */
  canonicalId: (recordType: string, id: string) => string | null;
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
export function createScreenRuns({ now, newId, canonicalId }: ScreenRunsDependencies): ScreenRuns {
  // In order of last use: the idle ones come first.
  const open = new Map<string, ScreenRun>();
  const openByUser = new Map<string, Set<string>>();
  const drop = (id: string) => {
    const run = open.get(id);
    if (!run) return false;
    open.delete(id);
    const ids = openByUser.get(run.userId)!;
    ids.delete(id);
    if (ids.size === 0) openByUser.delete(run.userId);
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
    const ids = openByUser.get(run.userId) ?? new Set<string>();
    ids.delete(id);
    openByUser.set(run.userId, ids.add(id));
  };
  return {
    start({ userId, employeeId }, steps, subjectId) {
      dropIdle();
      const ids = openByUser.get(userId);
      if (ids && ids.size >= MAX_OPEN_SCREEN_RUNS_PER_USER) drop(ids.values().next().value!);
      const id = newId();
      const run: ScreenRun = {
        userId,
        employeeId,
        subjectId,
        steps,
        visits: [],
        retainedBytes: 0,
        usedAt: 0,
      };
      use(id, run);
      return openVisit(id, run, steps[0]!);
    },
    giveResult(userId, id, given) {
      dropIdle();
      const run = open.get(id);
      if (run?.userId !== userId) return { outcome: "screen_run_not_found" };
      const visit = run.visits.at(-1)!;
      if (given.visit !== visit.number) return { outcome: "visit_not_open" };
      if (!Object.hasOwn(visit.step.next, given.result)) return { outcome: "result_not_offered" };
      const values = valuesOf(visit.step, given.state, canonicalId);
      if (typeof values === "string") return { outcome: "value_refused", value: values };
      const nextKey = visit.step.next[given.result]!;
      if (nextKey === null) {
        drop(id);
        return { outcome: "screen_run_ended", screenRunId: id };
      }
      if (visit.number >= MAX_VISITS_PER_SCREEN_RUN) return { outcome: "visit_limit_reached" };
      // A run the result ends keeps nothing, so only a run that goes on counts its values.
      const retainedBytes = run.retainedBytes + bytesOf(values);
      if (retainedBytes > MAX_RETAINED_VALUE_BYTES) return { outcome: "value_limit_reached" };
      run.retainedBytes = retainedBytes;
      visit.result = given.result;
      visit.values = values;
      use(id, run);
      const next = run.steps.find(({ key }) => key === nextKey)!;
      return { outcome: "visit_opened", visit: openVisit(id, run, next) };
    },
    close(userId, id) {
      dropIdle();
      return open.get(id)?.userId === userId && drop(id);
    },
  };
}

interface ScreenRun {
  userId: string;
  employeeId: string | null;
  subjectId: string | null;
  steps: readonly CheckedPageStep[];
  /** In order; the last is open. */
  visits: Visit[];
  /** The UTF-8 bytes of the record ids its visits keep. */
  retainedBytes: number;
  usedAt: number;
}

interface Visit {
  number: number;
  step: CheckedPageStep;
  /** Null while the visit is open. */
  result: string | null;
  values: Record<string, string | null>;
}

function openVisit(id: string, run: ScreenRun, step: CheckedPageStep): OpenVisit {
  const state = stateOf(run);
  const number = run.visits.length + 1;
  run.visits.push({ number, step, result: null, values: {} });
  return { screenRunId: id, number, step, state };
}

/** Each visited step's values come from its latest visit, as later visits overwrite earlier ones. */
function stateOf({ subjectId, employeeId, visits }: ScreenRun): PageState {
  // Entries, not assignments, so a step keyed `__proto__` stays an own property.
  const steps = Object.fromEntries(visits.map(({ step, values }) => [step.key, { values }]));
  return { run: { subject: subjectId }, me: employeeId, steps };
}

/**
 * The step's values read from the page state, each a record id in its stored form or null when
 * empty; or the name of the first value that is not an id of its record type.
 */
function valuesOf(
  step: CheckedPageStep,
  state: unknown,
  canonicalId: ScreenRunsDependencies["canonicalId"],
): Record<string, string | null> | string {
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

function bytesOf(values: Record<string, string | null>): number {
  return Object.values(values).reduce((sum, id) => sum + (id ? Buffer.byteLength(id) : 0), 0);
}
