import { type FieldError, invalidInput } from "@getbroccoli/sdk";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";

/** Starts a run when someone sends its form; the values are kept with the run as its event. */
export interface FormTrigger {
  kind: "on_form";
  /** Who the run is about: whoever sends the form, or the person they choose. */
  about: "person_starting" | "chosen_person";
  fields: StartFormField[];
}

/** One question of a start form. */
export interface StartFormField {
  key: string;
  label: string;
  kind: "text" | "date" | "choice";
  required: boolean;
  /** The answers of a `choice`; the answer itself is the value. */
  options?: string[];
}

/** The type of the event a sent form is kept as. */
export const FORM_SUBMITTED = "processes.form_submitted";

/** The longest text answer, the same as a short text custom field's order of size. */
const ANSWER_MAX_LENGTH = 2000;

/**
 * The answers a sent form gave, one per field, a blank one null; throws `INVALID_INPUT` naming each
 * field left blank, too long, not a date or not an option. Answers to other fields are dropped.
 */
export function readFormAnswers(
  fields: readonly StartFormField[],
  answers: Readonly<Record<string, unknown>>,
): Record<string, string | null> {
  const errors: FieldError[] = [];
  const read = fields.map((field) => {
    const answer = answers[field.key];
    const value = typeof answer === "string" ? answer.trim() || null : null;
    const code = answerProblem(field, value);
    if (code) errors.push({ field: field.key, code });
    return [field.key, value] as const;
  });
  if (errors.length > 0) throw invalidInput(errors);
  return Object.fromEntries(read);
}

function answerProblem(field: StartFormField, value: string | null): string | null {
  if (value === null) return field.required ? "required" : null;
  if (value.length > ANSWER_MAX_LENGTH) return "too_long";
  if (field.kind === "date" && !parseCalendarDate(value)) return "invalid";
  if (field.kind === "choice" && !field.options?.includes(value)) return "invalid";
  return null;
}
