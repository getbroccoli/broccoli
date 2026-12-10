import type { ActionStepDeclaration, ManualProcessDeclaration } from "@getbroccoli/sdk/processes";
import { z } from "zod";

import type { RegisteredActions } from "./checkManualProcesses";
import type { StepValues } from "./pageValues";
import { type CheckedActionStep, type CheckedStep, isActionStep } from "./pageSteps";

/**
 * Why an action step cannot run: an action no module registers, a `$step` reference to a value its
 * step does not return, a literal param its action's params schema refuses or does not take, no
 * param for a key the schema requires, or literal params only that the schema refuses together.
 */
export function actionProblem(
  { action }: ActionStepDeclaration,
  steps: ManualProcessDeclaration["steps"],
  actions: RegisteredActions,
): string | null {
  const registration = Object.hasOwn(actions, action.name) ? actions[action.name] : undefined;
  if (!registration) return `runs action ${action.name}, which no module registers`;
  const shape: Record<string, z.ZodType> | null =
    registration.params instanceof z.ZodObject ? registration.params.shape : null;
  for (const [name, value] of Object.entries(action.params)) {
    if (shape && !Object.hasOwn(shape, name)) {
      return `gives action ${action.name} param ${name}, which the action does not take`;
    }
    const references = referencesIn(value);
    for (const reference of stepReferencesOf(references)) {
      const reason = referenceProblem(reference, steps, actions);
      if (reason) return reason;
    }
    if (shape && !paramFits(shape[name]!, value, references.length > 0)) {
      return `gives action ${action.name} param ${name} a value its schema refuses`;
    }
  }
  const missing = Object.keys(shape ?? {}).find(
    (name) => !Object.hasOwn(action.params, name) && !shape![name]!.safeParse(undefined).success,
  );
  if (missing) return `gives action ${action.name} no param ${missing}, which its schema requires`;
  // Params all known now are checked whole too, as a schema may refuse a combination of them.
  const literal = Object.values(action.params).every((value) => referencesIn(value).length === 0);
  return literal && !registration.params.safeParse(action.params).success
    ? `gives action ${action.name} params its schema refuses`
    : null;
}

/** Why a `$step` reference names no value its step returns: a page step's own value, or an action's created `recordId`. */
function referenceProblem(
  reference: string,
  steps: ManualProcessDeclaration["steps"],
  actions: RegisteredActions,
): string | null {
  const match = STEP_REFERENCE.exec(reference);
  if (!match) return `reads $step ${reference}, which is not <step>.values.<name>`;
  const [, key, name] = match;
  const step = steps.find((each) => each.key === key);
  const returned =
    step?.kind === "page"
      ? Object.hasOwn(step.values ?? {}, name!)
      : step?.kind === "action" &&
        name === CREATED_RECORD_VALUE &&
        actions[step.action.name]?.creates !== undefined;
  return returned ? null : `reads ${reference}, which step ${key} does not return`;
}

/** The text of a `{ "$step": … }` param; undefined for any other value. */
export function stepReferenceOf(value: unknown): string | undefined {
  return isRecord(value) && Object.keys(value).length === 1 && typeof value.$step === "string"
    ? value.$step
    : undefined;
}

/** Whether a param is `{ "$run": "subject" }`. */
export function isSubjectReference(value: unknown): boolean {
  return isRecord(value) && Object.keys(value).length === 1 && value.$run === "subject";
}

/** The value an action step returns when its action created a record: that record's id. */
export const CREATED_RECORD_VALUE = "recordId";

/** `<step>.values.<name>`. */
export const STEP_REFERENCE = /^([^.]+)\.values\.([^.]+)$/;

/**
 * The references a param holds: the param itself when it is one, else the entries of a plain-object
 * param one level down.
 */
export function referencesIn(param: unknown): unknown[] {
  if (isReference(param)) return [param];
  return isRecord(param) ? Object.values(param).filter(isReference) : [];
}

/**
 * The value an action reads from a param: a `$step` reference's latest value (null when that step
 * was never visited), the run's subject for `$run`, or the literal itself. Inside a plain object,
 * each entry is resolved the same way.
 */
export function resolvedParam(
  param: unknown,
  latestValues: Readonly<Record<string, StepValues>>,
  subjectId: string,
): unknown {
  if (!isRecord(param) || isReference(param)) return resolvedValue(param, latestValues, subjectId);
  // Entries, not assignments, so an entry named `__proto__` stays an own property. A reference that
  // resolves to nothing is left out, keeping the stored value; only a literal null clears one.
  return Object.fromEntries(
    Object.entries(param).flatMap(([name, value]) => {
      const resolved = resolvedValue(value, latestValues, subjectId);
      return isReference(value) && resolved === null ? [] : [[name, resolved]];
    }),
  );
}

/** The record type a param's `$step` reference reads a list selection of; null for any other param. */
export function selectedRecordTypeOf(
  param: unknown,
  steps: ReadonlyMap<string, CheckedStep>,
): string | null {
  for (const reference of stepReferencesOf(referencesIn(param))) {
    const [key, , name] = reference.split(".");
    const step = steps.get(key!);
    if (!step || isActionStep(step) || !Object.hasOwn(step.values, name!)) continue;
    const value = step.values[name!]!;
    if (value.selected) return value.recordType;
  }
  return null;
}

/**
 * The first form value these actions read from a visited page step whose latest visit lacks it,
 * as its form had not loaded; null when none. A step never visited reads as null instead.
 */
export function missingFormValue(
  actions: readonly CheckedActionStep[],
  latestValues: Readonly<Record<string, StepValues>>,
  steps: ReadonlyMap<string, CheckedStep>,
): string | null {
  for (const param of actions.flatMap(({ action }) => Object.values(action.params))) {
    for (const reference of stepReferencesOf(referencesIn(param))) {
      const [key, , name] = reference.split(".") as [string, string, string];
      const step = steps.get(key);
      if (!step || isActionStep(step) || !Object.hasOwn(latestValues, key)) continue;
      const form = Object.hasOwn(step.values, name) && step.values[name]!.form;
      if (form && !Object.hasOwn(latestValues[key]!, name)) return name;
    }
  }
  return null;
}

/**
 * Whether the param fits its schema: whole when it holds no reference; with one, its literal entries
 * must fit the schema's entry type, and a param that is itself a reference stays unchecked.
 */
function paramFits(schema: z.ZodType, param: unknown, holdsReferences: boolean): boolean {
  if (!holdsReferences) return schema.safeParse(param).success;
  if (isReference(param)) return true;
  const literals = isRecord(param)
    ? Object.fromEntries(Object.entries(param).filter(([, entry]) => !isReference(entry)))
    : param;
  const forLiterals = schema instanceof z.ZodObject ? schema.partial() : schema;
  return forLiterals.safeParse(literals).success;
}

/** The `$step` reference texts among these reference values. */
function stepReferencesOf(references: readonly unknown[]): string[] {
  return references.flatMap((reference) => stepReferenceOf(reference) ?? []);
}

/** One `$step` reference's latest value, the run's subject for `$run`, or the literal itself. */
function resolvedValue(
  param: unknown,
  latestValues: Readonly<Record<string, StepValues>>,
  subjectId: string,
): unknown {
  if (isSubjectReference(param)) return subjectId;
  const reference = stepReferenceOf(param);
  if (reference === undefined) return param;
  const [key, , name] = reference.split(".");
  const values = Object.hasOwn(latestValues, key!) ? latestValues[key!]! : {};
  return Object.hasOwn(values, name!) ? values[name!] : null;
}

/** Whether a value is a reference to a step's value or to the run's subject. */
function isReference(value: unknown): boolean {
  return stepReferenceOf(value) !== undefined || isSubjectReference(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
