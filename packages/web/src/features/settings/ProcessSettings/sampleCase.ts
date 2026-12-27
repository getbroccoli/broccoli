import { addDays } from "@getbroccoli/web-sdk/format";

import { t } from "@/i18n";

import type { Clause, DraftView, StepDay, ValueField } from "./definition";

/** A made-up case to play a process through. */
export interface SampleCase {
  /** The day an event or a form starts it. */
  day: string;
  firstName: string;
  /** An employee's id, `sample:manager`, or null for nobody. */
  managerId: string | null;
  recordDates: Record<string, string | null>;
  values: Record<string, string | null>;
  /** The answer to each of a step's tasks; null leaves the task open. */
  answers: Answers;
}

/** What the admin changed about the made-up case. */
export type SampleEdits = Partial<SampleCase>;

export type Answers = Record<string, (string | null)[]>;

export const SAMPLE_MANAGER = "sample:manager";

/** A case that starts the process, with its dates a month away. */
export function sampleCaseOf(view: DraftView, today: string): SampleCase {
  const later = addDays(today, DAYS_AHEAD);
  const { trigger } = view.definition;
  const clauses = trigger?.kind === "on_event" ? (trigger.when ?? []) : [];
  return {
    day: today,
    firstName: t("processPreview.sampleName"),
    managerId: SAMPLE_MANAGER,
    recordDates: Object.fromEntries(recordDatesOf(view).map((field) => [field, later])),
    values: Object.fromEntries(
      view.fields.map((field) => [field.name, sampleValueOf(field, clauses, later)]),
    ),
    answers: {},
  };
}

/** The case with the admin's changes; a change to a field the draft no longer has is left out. */
export function editedCaseOf(sample: SampleCase, edits: SampleEdits): SampleCase {
  return {
    ...sample,
    ...edits,
    recordDates: withKnown(sample.recordDates, edits.recordDates),
    values: withKnown(sample.values, edits.values),
  };
}

/** The record's dates the process counts from. */
export function recordDatesOf({ definition: { trigger, steps } }: DraftView): string[] {
  const days = steps.flatMap((step) => [
    step.startOn,
    step.kind === "task" ? step.task.due : undefined,
  ]);
  const started = trigger?.kind === "on_record_date" ? [trigger.dateField] : [];
  return [...new Set([...started, ...days.flatMap(recordDateOf)])].filter(Boolean);
}

/** The answers with this task's; the step's earlier tasks stay as they were. */
export function answerWith(
  answers: Answers,
  { stepKey, attempt }: { stepKey: string; attempt: number },
  answer: string | null,
): Answers {
  const earlier = answers[stepKey] ?? [];
  const given = Array.from({ length: attempt - 1 }, (_, index) => earlier[index] ?? DONE);
  // A later task depends on this answer, so its own is asked again.
  return { ...answers, [stepKey]: [...given, answer] };
}

/** What finishes a task that asks for no answer. */
export const DONE = "done";

const DAYS_AHEAD = 30;

function withKnown(values: SampleCase["values"], edits: SampleCase["values"] = {}) {
  const known = Object.entries(edits).filter(([name]) => name in values);
  return { ...values, ...Object.fromEntries(known) };
}

function recordDateOf(day: StepDay | undefined): string[] {
  return typeof day?.from === "object" ? [day.from.recordDate] : [];
}

function sampleValueOf(
  { name, kind, options }: ValueField,
  clauses: readonly Clause[],
  later: string,
): string | null {
  const clause = clauses.find(({ field }) => field === name);
  if (clause?.in) return clause.in[0] ?? null;
  if (kind === "date") return later;
  const allowed = options.find(({ value }) => !clause?.notIn?.includes(value));
  return allowed?.value ?? t("processPreview.sampleText");
}
