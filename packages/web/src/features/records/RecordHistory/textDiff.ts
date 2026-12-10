import { diffLines } from "diff";

export type DiffRow =
  { kind: "added" | "removed" | "same"; text: string } | { kind: "folded"; lines: string[] };

const LONG_TEXT_LENGTH = 120;
/** Unchanged lines kept next to a change when a run of them folds. */
const CONTEXT_LINES = 2;
/** A fold hides at least this many lines, so its label is never longer than what it hides. */
const MIN_FOLDED_LINES = 3;

/** Whether a change reads better as a line diff than as two values side by side. */
export function isLongChange(
  oldValue: string | null,
  newValue: string | null,
  markdown: boolean,
): boolean {
  return (
    markdown ||
    [oldValue, newValue].some(
      (value) => (value ?? "").includes("\n") || (value ?? "").length > LONG_TEXT_LENGTH,
    )
  );
}

/** How many lines changed: the larger of the lines added and the lines removed. */
export function diffSummary(
  oldValue: string | null,
  newValue: string | null,
): { kind: "changed" | "added" | "removed"; lines: number } {
  const parts = diffLines(closed(oldValue), closed(newValue));
  const count = (kind: "added" | "removed") =>
    parts.filter((part) => part[kind]).reduce((sum, part) => sum + linesOf(part.value).length, 0);
  const added = count("added");
  const removed = count("removed");
  if (!oldValue) return { kind: "added", lines: added };
  if (!newValue) return { kind: "removed", lines: removed };
  return { kind: "changed", lines: Math.max(added, removed) };
}

/** One row per line, removed before added within a change, long unchanged runs folded. */
export function diffRows(oldValue: string | null, newValue: string | null): DiffRow[] {
  // shortcut: per-line rendering, upgrade to block-level diff when code or tables show up in history
  const rows: DiffRow[] = [];
  let run: string[] = [];
  const flushRun = (before: boolean, after: boolean) => {
    rows.push(...foldedRun(run, before, after));
    run = [];
  };
  for (const part of diffLines(closed(oldValue), closed(newValue))) {
    const lines = linesOf(part.value);
    if (!part.added && !part.removed) {
      run.push(...lines);
      continue;
    }
    flushRun(rows.length > 0, true);
    const kind = part.added ? "added" : "removed";
    rows.push(...lines.map((text): DiffRow => ({ kind, text })));
  }
  flushRun(rows.length > 0, false);
  return rows;
}

/** The run's lines, folding its middle when at least three lines remain beside the kept context. */
function foldedRun(lines: string[], before: boolean, after: boolean): DiffRow[] {
  const head = before ? CONTEXT_LINES : 0;
  const tail = after ? CONTEXT_LINES : 0;
  const same = (text: string): DiffRow => ({ kind: "same", text });
  if (lines.length - head - tail < MIN_FOLDED_LINES) return lines.map(same);
  return [
    ...lines.slice(0, head).map(same),
    { kind: "folded", lines: lines.slice(head, lines.length - tail) },
    ...lines.slice(lines.length - tail).map(same),
  ];
}

/** A value ending in a newline, so a line appended to it is not read as that line's own change. */
function closed(value: string | null): string {
  const text = value ?? "";
  return text === "" || text.endsWith("\n") ? text : `${text}\n`;
}

function linesOf(value: string): string[] {
  if (value === "") return [];
  return (value.endsWith("\n") ? value.slice(0, -1) : value).split("\n");
}
