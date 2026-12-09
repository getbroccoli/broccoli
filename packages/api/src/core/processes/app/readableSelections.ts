import { ApplicationError } from "@getbroccoli/sdk";
import type { RecordType, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordPortService } from "../../records";
import type { PageState, StepValues, ValueBindings } from "../domain";

// The records a run's pages select, as whoever sees them may read them now.

/** The ids among these the person can read now, read in one go. */
export async function readableIds(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  recordType: string,
  ids: readonly string[],
): Promise<Set<string>> {
  // A public visitor reads no record, not even one their own run created: their pages show none.
  if (ids.length === 0 || ctx.publicVisitor) return new Set();
  const registration = registry[recordType as RecordType];
  // A type that reads its own records, as tasks do, answers for them itself.
  if (registration && "readableIds" in registration) return registration.readableIds(ctx, ids);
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
 * The page's state with each selection, and the run's subject of `subjectRecordType`, the viewer
 * cannot read now cleared: earlier pages may be someone else's, or their access may have changed.
 * A public visitor's holds only what their inputs took, never a record's id.
 */
export async function readableState(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  bindings: ValueBindings,
  state: PageState,
  subjectRecordType: string | null,
): Promise<PageState> {
  const { subject } = state.run;
  const subjectShown =
    subject !== null &&
    subjectRecordType !== null &&
    (await readableIds(ctx, registry, subjectRecordType, [subject])).has(subject);
  const entries = Object.entries(state.steps).map(([stepKey, { values }]) => ({ stepKey, values }));
  const shown = ctx.publicVisitor ? typedValues(bindings, entries) : entries;
  const readable = await readableValues(ctx, registry, bindings, shown);
  return {
    ...state,
    run: { ...state.run, subject: subjectShown ? subject : null },
    steps: Object.fromEntries(readable.map(({ stepKey, values }) => [stepKey, { values }])),
  };
}

/** Each entry's values its step's inputs took, alone; an entry with none is left out. */
function typedValues(bindings: ValueBindings, entries: readonly StepEntry[]): StepEntry[] {
  return entries.flatMap(({ stepKey, values }) => {
    const bound = Object.hasOwn(bindings, stepKey) ? bindings[stepKey]! : {};
    const typed = Object.entries(values).filter(
      ([name]) => Object.hasOwn(bound, name) && bound[name]!.input,
    );
    return typed.length > 0 ? [{ stepKey, values: Object.fromEntries(typed) }] : [];
  });
}

type StepEntry = { stepKey: string; values: StepValues };

/**
 * A stored run's visits as the viewer may see them: each selection they cannot read now cleared,
 * and no values at all for a run stored without its values' bindings, which could not be checked.
 */
export async function readableVisits<V extends { stepKey: string; values: StepValues }>(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  bindings: ValueBindings | null,
  visits: readonly V[],
): Promise<V[]> {
  if (!bindings) return visits.map((visit) => ({ ...visit, values: {} }));
  return readableValues(ctx, registry, bindings, visits);
}

/** Each entry's values with the selections the viewer cannot read cleared, read in one go per record type. */
async function readableValues<V extends { stepKey: string; values: StepValues }>(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  bindings: ValueBindings,
  entries: readonly V[],
): Promise<V[]> {
  const selections = entries.flatMap(({ stepKey, values }, index) => {
    const bound = Object.hasOwn(bindings, stepKey) ? bindings[stepKey]! : {};
    return Object.entries(values).flatMap(([name, id]) => {
      const value = Object.hasOwn(bound, name) ? bound[name]! : null;
      const recordType = value?.selected && value.recordType;
      return recordType && id ? [{ index, name, recordType, id }] : [];
    });
  });
  const readable = new Map<string, Set<string>>();
  for (const recordType of new Set(selections.map((selection) => selection.recordType))) {
    const ids = selections.filter((each) => each.recordType === recordType).map(({ id }) => id);
    readable.set(recordType, await readableIds(ctx, registry, recordType, [...new Set(ids)]));
  }
  const cleared = entries.map((entry) => ({ ...entry, values: { ...entry.values } }));
  for (const { index, name, recordType, id } of selections) {
    if (!readable.get(recordType)!.has(id)) cleared[index]!.values[name] = null;
  }
  return cleared.map((entry) => ({
    ...entry,
    values: withoutMarkdown(bindings, entry.stepKey, entry.values),
  }));
}

/** A viewer never gets a Markdown form field's text back: only the action step it feeds reads it. */
function withoutMarkdown(bindings: ValueBindings, stepKey: string, values: StepValues): StepValues {
  const bound = Object.hasOwn(bindings, stepKey) ? bindings[stepKey]! : {};
  return Object.fromEntries(
    Object.entries(values).filter(
      ([name]) => !(Object.hasOwn(bound, name) && bound[name]!.markdown),
    ),
  );
}
