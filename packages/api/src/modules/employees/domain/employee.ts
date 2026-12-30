import { z } from "zod";
import { ApplicationError, invalidInput, type FieldError } from "@getbroccoli/sdk";
import { parseUuid } from "@getbroccoli/sdk";
import { type CalendarDate, parseCalendarDate } from "@getbroccoli/sdk/dates";
import { fieldErrorCode, fieldErrorsOf } from "@getbroccoli/sdk";
import { type Employee, locationNameSchema } from "@getbroccoli/sdk/employees";
import type { FieldChange } from "@getbroccoli/sdk/records";

import type { ListOrder } from "@getbroccoli/sdk/db";
import { changeReasonSchema } from "../../../core/records";

const NAME_MAX_LENGTH = 100;
const EMAIL_MAX_LENGTH = 254;
const JOB_TITLE_MAX_LENGTH = 100;

/** What a list of employees can be sorted by. */
export type EmployeeOrderField = "NAME" | "EMAIL" | "START_DATE" | "CUSTOM_FIELD";

/** How a list of employees, or of people about to become employees, is sorted. */
export type EmployeeOrder = ListOrder<EmployeeOrderField>;

export interface NewEmployeeInput {
  firstName: string;
  lastName: string;
  /** None for someone who does not sign in. */
  email?: string | null;
  jobTitle?: string | null;
  startDate?: string | null;
}

export type NewEmployee = Omit<
  Employee,
  "id" | "avatarFileId" | "createdAt" | "userId" | "locationId" | "departmentId"
> & {
  /** First working day: the start of their first employment. */
  startDate: CalendarDate | null;
};

/** An employee an import adds, whom it tells apart by their email. */
export type ImportedEmployee = NewEmployee & { email: string };

/** The fields an update sends; an absent field stays as it is, and null clears a nullable one. */
export interface EmployeeUpdateInput {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  jobTitle?: string | null;
  startDate?: string | null;
  /** Last day of their latest employment; null for none. */
  endDate?: string | null;
  /** Their direct manager's employee id; null for none. */
  managerId?: string | null;
  /** Their location's id; null for none. */
  locationId?: string | null;
  /** Their department's id; null for none. */
  departmentId?: string | null;
  /** Why the change is made, kept on its history line. */
  changeReason?: string | null;
  /** Custom field values to set, each null to empty it; null or absent changes none. */
  fields?: readonly { fieldId: string; valueJson?: unknown }[] | null;
}

/** The employee's own fields an update changes or a history line compares; an absent one stays out. */
export type EmployeeChanges = Partial<NewEmployee & { endDate: CalendarDate | null }>;

/** A validated update: the fields to change, normalised, the manager, the location, the department and the reason for its history line. */
export interface EmployeeUpdate {
  changes: EmployeeChanges;
  /** Absent: unchanged; null: no manager. Not checked to be an employee yet. */
  managerId?: string | null;
  /** Absent: unchanged; null: no location. Not checked to be a location yet. */
  locationId?: string | null;
  /** Absent: unchanged; null: no department. Not checked to be a department yet. */
  departmentId?: string | null;
  reason: string | null;
}

/** Work emails are unique: another employee already has this one. */
export class EmailTakenError extends Error {
  constructor() {
    super("Another employee already has this email");
    this.name = "EmailTakenError";
  }
}

/** The employee still has documents, which a delete keeps rather than lose them and their bytes. */
export class EmployeeHasDocumentsError extends ApplicationError {
  constructor() {
    super("CONFLICT", "Delete this employee's documents first.");
    this.name = "EmployeeHasDocumentsError";
  }
}

const name = z.string().trim().min(1).max(NAME_MAX_LENGTH);

const optionalDate = z
  .string()
  .transform((value, context) => {
    const date = parseCalendarDate(value);
    if (!date) {
      context.addIssue({ code: "custom", message: "Not a calendar date" });
      return z.NEVER;
    }
    return date;
  })
  .nullish()
  .transform((date) => date ?? null);

const email = z.string().trim().toLowerCase().max(EMAIL_MAX_LENGTH).pipe(z.email());

const newEmployeeSchema = z.object({
  firstName: name,
  lastName: name,
  email: z
    .string()
    .nullish()
    .transform((value) => value?.trim() || null)
    .pipe(email.nullable()),
  jobTitle: z
    .string()
    .trim()
    .max(JOB_TITLE_MAX_LENGTH)
    .nullish()
    .transform((title) => title || null),
  startDate: optionalDate,
});

const importedEmployeeSchema = newEmployeeSchema.extend({ email });

// An absent field stays absent: `partial` skips its normalisation, so it does not become null.
const employeeUpdateSchema = newEmployeeSchema.partial().extend({
  endDate: optionalDate.optional(),
  managerId: z.string().nullish(),
  locationId: z.string().nullish(),
  departmentId: z.string().nullish(),
  changeReason: changeReasonSchema,
});

/** Validates and normalises a new employee; throws `INVALID_INPUT` naming each bad field. */
export function parseNewEmployee(input: NewEmployeeInput): NewEmployee {
  const result = newEmployeeSchema.safeParse(input);
  if (!result.success) {
    throw invalidInput(fieldErrorsOf(result.error));
  }
  return result.data;
}

/** Validates and normalises the fields an update sends; throws `INVALID_INPUT` naming each bad field. */
export function parseEmployeeUpdate(input: EmployeeUpdateInput): EmployeeUpdate {
  const result = employeeUpdateSchema.safeParse(input);
  if (!result.success) {
    // A name sent as null is a cleared one, refused like a blank one.
    const cleared = (field: string) => input[field as keyof EmployeeUpdateInput] === null;
    throw invalidInput(
      fieldErrorsOf(result.error).map((error) =>
        cleared(error.field) ? { ...error, code: "required" } : error,
      ),
    );
  }
  const { changeReason: reason, managerId, locationId, departmentId, ...changes } = result.data;
  return {
    changes,
    reason,
    ...(managerId !== undefined && { managerId }),
    ...(locationId !== undefined && { locationId }),
    ...(departmentId !== undefined && { departmentId }),
  };
}

/** The fields an update sends, by their input names, and each custom field by its id; the reason is not a field. */
export function fieldsSent({ fields, ...input }: EmployeeUpdateInput): string[] {
  return [
    ...Object.entries(input)
      .filter(([field, value]) => field !== "changeReason" && value !== undefined)
      .map(([field]) => field),
    ...(fields ?? []).map(({ fieldId }) => fieldId),
  ];
}

/**
 * How a change turned `before` into `after`, field by field, as history keeps it: a new employee
 * has no `before`, a deleted one no `after`. Fields that did not change, or that neither side
 * holds, are left out.
 */
export function employeeChanges(
  before: EmployeeChanges | null,
  after: EmployeeChanges | null,
): FieldChange[] {
  return HISTORY_FIELDS.flatMap((field) => {
    const oldValue = before?.[field] ?? null;
    const newValue = after?.[field] ?? null;
    return oldValue === newValue ? [] : [{ field, oldValue, newValue }];
  });
}

/** An employee to import, normalised, or null for input that does not make one, such as one without an email. */
export function parseImportedEmployee(input: NewEmployeeInput): ImportedEmployee | null {
  const result = importedEmployeeSchema.safeParse(input);
  return result.success ? result.data : null;
}

/** Why `input` cannot be imported, by field; empty when it can. */
export function importedEmployeeErrors(input: NewEmployeeInput): FieldError[] {
  const result = importedEmployeeSchema.safeParse(input);
  return result.success ? [] : fieldErrorsOf(result.error);
}

/** One field of an employee to import, or their location's name, as the rules normalise it, or why they refuse it. */
export function parseImportedField(
  field: keyof NewEmployeeInput | "location",
  value: string,
): { value: string | null } | { code: string } {
  const schema = field === "location" ? locationNameSchema : importedEmployeeSchema.shape[field];
  const result = schema.safeParse(value);
  return result.success
    ? { value: result.data ?? null }
    : { code: fieldErrorCode(result.error.issues[0]!) };
}

/** The fields whose changes history keeps, in the order a history line lists them. */
const HISTORY_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "jobTitle",
  "startDate",
  "endDate",
] as const;

/** The most employees one call invites or changes. */
const MAX_SELECTED_EMPLOYEES = 1_000;

/**
 * The ids a read asks for, canonical and each once in the order asked; an id that is no uuid names
 * nobody. More than 1000, counted as asked, are refused before any is read.
 */
export function parseAskedEmployeeIds(employeeIds: readonly string[]): string[] {
  if (employeeIds.length > MAX_SELECTED_EMPLOYEES) {
    throw invalidInput([{ field: "ids", code: "too_many" }]);
  }
  return [...new Set(employeeIds.flatMap((id) => parseUuid(id) ?? []))];
}

/** Canonical ids, each once; an id that is no uuid names no employee. */
export function parseEmployeeIds(employeeIds: readonly string[]): string[] {
  const parsedIds = employeeIds.map(parseUuid);
  if (parsedIds.some((id) => id === null)) {
    throw new ApplicationError("NOT_FOUND", "No employee has this id.");
  }
  // Parsed first, so one id in two cases counts once.
  const ids = [...new Set(parsedIds as string[])];
  if (ids.length === 0) {
    throw invalidInput([{ field: "employeeIds", code: "required" }]);
  }
  if (ids.length > MAX_SELECTED_EMPLOYEES) {
    throw invalidInput([{ field: "employeeIds", code: "too_many" }]);
  }
  return ids;
}
