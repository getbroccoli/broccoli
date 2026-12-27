import { APPROVAL_STEP, type DefinitionDraft, type Step } from "../../definition";

export const START_ID = "start";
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
  const cards: Card[] = [...steps];
  if (approval) {
    const after = approval.steps.map((step) => ({ step, when: null }));
    cards.push({ key: APPROVAL_STEP, after });
  }
  const cardOf = new Map(cards.map((card) => [card.key, card]));
  const rowOf = new Map([[START_ID, 0]]);
  for (const { key } of cards) rowOf.set(key, rowOfCard(key, cardOf, new Set()));
  return {
    rowOf,
    positionOf: positionsOf(rowOf),
    lines: cards.flatMap((card) => linesTo(card, cardOf)),
  };
}

/** A step, or the approval, which waits for the steps that decide it. */
type Card = Pick<Step, "key" | "after">;

const COLUMN_GAP = 32;
const ROW_GAP = 56;

/** One below the lowest step it waits for; a step already on the way counts as none. */
function rowOfCard(
  key: string,
  cardOf: ReadonlyMap<string, Card>,
  onTheWay: ReadonlySet<string>,
): number {
  const earlier = waitedFor(cardOf.get(key)!, cardOf).filter((step) => !onTheWay.has(step));
  const path = new Set([...onTheWay, key]);
  return 1 + Math.max(0, ...earlier.map((step) => rowOfCard(step, cardOf, path)));
}

function waitedFor({ key, after }: Card, cardOf: ReadonlyMap<string, Card>): string[] {
  return after
    .filter((entry) => !entry.again && entry.step !== key && cardOf.has(entry.step))
    .map(({ step }) => step);
}

function linesTo({ key, after }: Card, cardOf: ReadonlyMap<string, Card>): ProcessLine[] {
  const lines = after
    .filter((entry) => cardOf.has(entry.step))
    .map((entry) => ({
      from: entry.step,
      to: key,
      result: entry.when?.result ?? null,
      again: Boolean(entry.again),
    }));
  if (after.some(({ again }) => !again)) return lines;
  return [{ from: START_ID, to: key, result: null, again: false }, ...lines];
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
