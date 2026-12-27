import type { DefinitionDraft, Step } from "../../definition";

export const START_ID = "start";
export const APPROVAL_ID = "approval";
export const CARD_WIDTH = 256;
export const CARD_HEIGHT = 124;

/** A connection between two cards. */
export interface ProcessLine {
  from: string;
  to: string;
  /** The answer it needs; null when any will do. */
  result: string | null;
  /** Whether it has the step done over. */
  again: boolean;
}

export interface ProcessLayout {
  /** Each card's row from the top. */
  rowOf: ReadonlyMap<string, number>;
  positionOf: ReadonlyMap<string, { x: number; y: number }>;
  lines: ProcessLine[];
}

/** Cards in rows, each below everything it waits for, and the lines between them. */
export function processLayoutOf({ steps, approval }: DefinitionDraft): ProcessLayout {
  const stepOf = new Map(steps.map((step) => [step.key, step]));
  const rowOf = new Map([[START_ID, 0]]);
  for (const { key } of steps) rowOf.set(key, rowOfStep(key, stepOf, new Set()));
  const deciders = (approval?.steps ?? []).filter((key) => stepOf.has(key));
  if (approval) {
    rowOf.set(APPROVAL_ID, Math.max(0, ...deciders.map((key) => rowOf.get(key)!)) + 1);
  }
  const decisions = deciders.map((from) => ({ from, to: APPROVAL_ID, result: null, again: false }));
  return {
    rowOf,
    positionOf: positionsOf(rowOf),
    lines: [...steps.flatMap((step) => linesTo(step, stepOf)), ...decisions],
  };
}

const COLUMN_GAP = 32;
const ROW_GAP = 56;

/** One below the lowest step it waits for; a step already on the way counts as none. */
function rowOfStep(
  key: string,
  stepOf: ReadonlyMap<string, Step>,
  onTheWay: ReadonlySet<string>,
): number {
  const earlier = waitedFor(stepOf.get(key)!, stepOf).filter((step) => !onTheWay.has(step));
  const path = new Set([...onTheWay, key]);
  return 1 + Math.max(0, ...earlier.map((step) => rowOfStep(step, stepOf, path)));
}

function waitedFor({ key, after }: Step, stepOf: ReadonlyMap<string, Step>): string[] {
  return after
    .filter((entry) => !entry.again && entry.step !== key && stepOf.has(entry.step))
    .map(({ step }) => step);
}

function linesTo(step: Step, stepOf: ReadonlyMap<string, Step>): ProcessLine[] {
  const lines = step.after
    .filter((entry) => stepOf.has(entry.step))
    .map((entry) => ({
      from: entry.step,
      to: step.key,
      result: entry.when?.result ?? null,
      again: Boolean(entry.again),
    }));
  if (step.after.some(({ again }) => !again)) return lines;
  return [{ from: START_ID, to: step.key, result: null, again: false }, ...lines];
}

/** Each row centred on the same line. */
function positionsOf(rowOf: ReadonlyMap<string, number>) {
  const rows = Map.groupBy(rowOf.keys(), (id) => rowOf.get(id)!);
  const width = CARD_WIDTH + COLUMN_GAP;
  return new Map(
    [...rows].flatMap(([row, ids]) =>
      ids.map((id, index) => [
        id,
        { x: (index - (ids.length - 1) / 2) * width, y: row * (CARD_HEIGHT + ROW_GAP) },
      ]),
    ),
  );
}
