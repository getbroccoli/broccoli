import { invalidInput } from "@getbroccoli/sdk";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import { z } from "zod";

import { type PreviewScenario, type ProcessDefinition, recordEmployeeFields } from "../domain";

/** A made-up case to play a definition through; nothing in it is looked up. */
export interface PreviewInput {
  definition: unknown;
  /** The day the event or the form starts the run. */
  day: string;
  subjectFirstName: string;
  /** Who the manager is: an employee's id, `sample:manager`, or null for nobody. */
  managerId: string | null;
  /** The record's dates by field. */
  recordDates: unknown;
  /** What the event or the form holds, by field. */
  values: unknown;
  /** What each step's task is given, one answer per time it starts, by step key. */
  answers: unknown;
}

/** The people a preview makes up; a role has its real holder. */
export const SAMPLE_PEOPLE = {
  subject: "sample:subject",
  manager: "sample:manager",
  owner: "sample:owner",
  recordEmployee: (field: string) => `sample:field:${field}`,
} as const;

/** The case as the preview plays it; INVALID_INPUT for values of another shape. */
export function readPreviewScenario(
  definition: ProcessDefinition,
  { day, subjectFirstName, managerId, ...input }: PreviewInput,
): PreviewScenario {
  return {
    day: readDay(day),
    recordDates: read(datesSchema, "recordDates", input.recordDates),
    values: read(valuesSchema, "values", input.values),
    answers: read(answersSchema, "answers", input.answers),
    subject: { firstName: subjectFirstName },
    candidates: {
      subject: SAMPLE_PEOPLE.subject,
      subjects_manager: managerId,
      workspace_owner: SAMPLE_PEOPLE.owner,
      record_employee: Object.fromEntries(
        recordEmployeeFields(definition).map((name) => [name, SAMPLE_PEOPLE.recordEmployee(name)]),
      ),
      process_role: Object.fromEntries(
        (definition.roles ?? []).map(({ key, employeeId }) => [key, employeeId]),
      ),
    },
  };
}

function readDay(day: string) {
  const date = parseCalendarDate(day);
  if (!date) throw invalidInput([{ field: "day", code: "invalid" }]);
  return date;
}

function read<Read>(schema: z.ZodType<Read>, field: string, value: unknown): Read {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw invalidInput([{ field, code: "invalid" }]);
  return parsed.data;
}

const datesSchema = z.record(
  z.string(),
  z
    .string()
    .transform((value, context) => {
      const date = parseCalendarDate(value);
      if (!date) context.addIssue("Not a date");
      return date ?? null;
    })
    .nullable(),
);
const valuesSchema = z.record(z.string(), z.string().nullable());
/** Each answer starts its step's followers once more, so a short list also bounds the preview. */
const answersSchema = z.record(z.string(), z.array(z.string().nullable()).max(10));
