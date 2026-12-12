import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import {
  MAX_INPUT_LENGTHS,
  MAX_MARKDOWN_LENGTH,
  MONTH_INPUT_PATTERN,
  pageInputsOf,
  stateValueAt,
} from "@getbroccoli/web-sdk/pages";

import type { CheckedPageStep, CheckedValue } from "./pageSteps";
import type { ScreenRunsDependencies } from "./screenRuns";

/** The page's state at a visit: the run's subject record id, the viewer's employee id, and each visited step's latest values. */
export interface PageState {
  run: { subject: string | null };
  me: string | null;
  steps: Record<string, { values: StepValues }>;
}

/** A step's values by name: record ids or a form's Markdown text, null when empty. */
export type StepValues = Record<string, string | null>;

/**
 * The step's values read from the page state, each a record id in its stored form, a form's
 * Markdown text as sent, or null when empty; or the first value that is not an id of its record
 * type or Markdown text within its length. A form's value the state lacks, as a form not yet
 * loaded would, is left out, so it never clears what a record holds: a result that saves refuses
 * it. A form input's value is its text, refused unless it fits its kind's length and, when
 * required, holds more than blanks; an input the step does not return is checked the same.
 */
export function valuesOf(
  step: CheckedPageStep,
  state: unknown,
  canonicalId: ScreenRunsDependencies["canonicalId"],
  saving: boolean,
):
  | { values: StepValues }
  | { refused: { outcome: "value_refused" | "value_missing" | "value_unfit"; value: string } } {
  // Entries, not assignments, so a value named `__proto__` stays an own property.
  const values: [string, string | null][] = [];
  for (const [name, { path, recordType, form, markdown, input }] of Object.entries(step.values)) {
    const value = stateValueAt(state, path);
    if (input) {
      const text = inputText(value, input);
      if (text === undefined) return { refused: { outcome: "value_unfit", value: name } };
      values.push([name, text]);
      continue;
    }
    // A form holds each of its fields once loaded; a list's empty selection is none.
    if (value === undefined && form) {
      if (saving) return { refused: { outcome: "value_missing", value: name } };
      continue;
    }
    if (markdown) {
      if (value === undefined || value === null || value === "") {
        values.push([name, null]);
        continue;
      }
      if (typeof value !== "string" || value.length > MAX_MARKDOWN_LENGTH) {
        return { refused: { outcome: "value_unfit", value: name } };
      }
      values.push([name, value]);
      continue;
    }
    if (value === undefined || value === null) {
      values.push([name, null]);
      continue;
    }
    const id = typeof value === "string" ? canonicalId(recordType!, value) : null;
    if (id === null) return { refused: { outcome: "value_refused", value: name } };
    values.push([name, id]);
  }
  // Every input on the page counts, though the step keeps only those it returns.
  const returned = new Set(Object.values(step.values).map(({ path }) => path));
  for (const { path, ...input } of pageInputsOf(step.page.spec)) {
    if (!returned.has(path) && inputText(stateValueAt(state, path), input) === undefined) {
      return { refused: { outcome: "value_unfit", value: path } };
    }
  }
  return { values: Object.fromEntries(values) };
}

/** An input's text, null when empty and optional; undefined when it does not fit its input. */
function inputText(
  value: unknown,
  { kind, required }: NonNullable<CheckedValue["input"]>,
): string | null | undefined {
  if (value === undefined || value === null || value === "") return required ? undefined : null;
  if (typeof value !== "string" || value.length > MAX_INPUT_LENGTHS[kind]) return undefined;
  // A date or month input sends what the app picked, and only a real day or month is one a record holds.
  if (kind === "date") return parseCalendarDate(value);
  if (kind === "month") return MONTH_INPUT_PATTERN.test(value) ? value : undefined;
  return required && value.trim() === "" ? undefined : value;
}

/** The UTF-8 bytes of these values as JSON, names and nulls included, as a run's retained budget counts them. */
export function bytesOf(values: StepValues): number {
  return Buffer.byteLength(JSON.stringify(values));
}

/** The bytes these action visits keep: `{ recordId }` for one that created a record, else `{}`. */
export function actionVisitBytesOf(
  actions: readonly { visit: number }[],
  created: ReadonlyMap<number, string>,
): number {
  return actions.reduce((sum, { visit }) => {
    const recordId = created.get(visit);
    return sum + bytesOf(recordId ? { recordId } : {});
  }, 0);
}
