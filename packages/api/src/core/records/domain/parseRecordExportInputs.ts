import { z } from "zod";
import { invalidInput } from "@getbroccoli/sdk";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { RecordExportInputValues, RecordExportRegistration } from "@getbroccoli/sdk/records";

const valuesSchema = z.record(z.string(), z.string()).nullish();

/** The answers to everything the format asks; refuses a missing, malformed or unasked one by name. */
export function parseRecordExportInputs(
  { inputs = [] }: Pick<RecordExportRegistration, "inputs">,
  answers: unknown,
): RecordExportInputValues {
  const parsed = valuesSchema.safeParse(answers);
  if (!parsed.success) throw invalidInput([{ field: "inputsJson", code: "invalid" }]);
  const values = parsed.data ?? {};
  const asked = new Set(inputs.map(({ name }) => name));
  const problems = [
    ...inputs.flatMap(({ name, label }) => {
      if (!values[name]) {
        return [{ field: name, code: "required", message: `Fill in ${label}.` }];
      }
      return parseCalendarDate(values[name])
        ? []
        : [{ field: name, code: "invalid", message: `${label} must be a date, YYYY-MM-DD.` }];
    }),
    ...Object.keys(values).flatMap((name) =>
      asked.has(name) ? [] : [{ field: name, code: "unknown" }],
    ),
  ];
  if (problems.length > 0) throw invalidInput(problems);
  return values;
}
