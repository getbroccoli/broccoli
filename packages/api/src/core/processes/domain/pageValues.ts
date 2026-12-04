import { stateValueAt } from "@broccoli/web-sdk/pages";

import type { CheckedPageStep } from "./pageSteps";
import type { ScreenRunsDependencies, StepValues } from "./screenRuns";

/**
 * The step's values read from the page state, each a record id in its stored form or null when
 * empty; or the name of the first value that is not an id of its record type.
 */
export function valuesOf(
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
