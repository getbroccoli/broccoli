import { ApplicationError } from "@broccoli/sdk";
import type { RecordType, RecordTypeRegistry } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import { createRecordPortService } from "../../records";
import type { CheckedStep, PageState } from "../domain";

// The records a run's pages select, as whoever sees them may read them now.

/** The ids among these the person can read now, read in one go. */
export async function readableIds(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  recordType: string,
  ids: readonly string[],
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  try {
    const port = createRecordPortService(registry);
    const rows = await port.readRecordsByIds(ctx, recordType as RecordType, ids, []);
    return new Set(rows.map(({ id }) => id));
  } catch (error) {
    // Without any read grant on the type, the record is as unknown as a missing one.
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") return new Set();
    throw error;
  }
}

/**
 * The page's state with each selection the viewer cannot read now cleared: earlier pages may be
 * someone else's, or their access may have changed since.
 */
export async function readableState(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  steps: ReadonlyMap<string, CheckedStep>,
  state: PageState,
): Promise<PageState> {
  const selections = Object.entries(state.steps).flatMap(([stepKey, { values }]) => {
    const step = steps.get(stepKey);
    if (!step || "action" in step) return [];
    return Object.entries(values).flatMap(([name, id]) => {
      const value = Object.hasOwn(step.values, name) ? step.values[name]! : null;
      return value?.selected && id ? [{ stepKey, name, recordType: value.recordType, id }] : [];
    });
  });
  const readable = new Map<string, Set<string>>();
  for (const recordType of new Set(selections.map((selection) => selection.recordType))) {
    const ids = selections.filter((each) => each.recordType === recordType).map(({ id }) => id);
    readable.set(recordType, await readableIds(ctx, registry, recordType, [...new Set(ids)]));
  }
  const cleared = structuredClone(state.steps);
  for (const { stepKey, name, recordType, id } of selections) {
    if (!readable.get(recordType)!.has(id)) cleared[stepKey]!.values[name] = null;
  }
  return { ...state, steps: cleared };
}
