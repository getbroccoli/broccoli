import { stateValueAt } from "@broccoli/web-sdk/pages";

import type { CheckedPageStep } from "./pageSteps";
import type { ScreenRunsDependencies } from "./screenRuns";

/** The page's state at a visit: the run's subject record id, the viewer's employee id, and each visited step's latest values. */
export interface PageState {
  run: { subject: string | null };
  me: string | null;
  steps: Record<string, { values: StepValues }>;
}

/** A step's values by name: record ids, null when empty. */
export type StepValues = Record<string, string | null>;

/**
 * The step's values read from the page state, each a record id in its stored form or null when
 * empty; or the first value that is not an id of its record type. A form's value the state lacks,
 * as a form not yet loaded would, is left out, so it never clears what a record holds: a result
 * that saves refuses it.
 */
export function valuesOf(
  step: CheckedPageStep,
  state: unknown,
  canonicalId: ScreenRunsDependencies["canonicalId"],
  saving: boolean,
):
  | { values: StepValues }
  | { refused: { outcome: "value_refused" | "value_missing"; value: string } } {
  // Entries, not assignments, so a value named `__proto__` stays an own property.
  const values: [string, string | null][] = [];
  for (const [name, { path, recordType, form }] of Object.entries(step.values)) {
    const value = stateValueAt(state, path);
    // A form holds each of its fields once loaded; a list's empty selection is none.
    if (value === undefined && form) {
      if (saving) return { refused: { outcome: "value_missing", value: name } };
      continue;
    }
    if (value === undefined || value === null) {
      values.push([name, null]);
      continue;
    }
    const id = typeof value === "string" ? canonicalId(recordType, value) : null;
    if (id === null) return { refused: { outcome: "value_refused", value: name } };
    values.push([name, id]);
  }
  return { values: Object.fromEntries(values) };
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
