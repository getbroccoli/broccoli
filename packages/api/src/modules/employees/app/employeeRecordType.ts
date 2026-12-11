import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { FieldDescription, RecordTypeRegistration } from "@getbroccoli/sdk/records";
import { isInRecordScope } from "@getbroccoli/sdk/security";

import {
  employeeFieldValuesRepository,
  employeeRepository,
  employees,
  employmentRepository,
} from "../db";

/** The fields an employee update may change, by their input names; `avatar` arrives with the photo upload. */
const EDITABLE_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "jobTitle",
  "locationId",
  "departmentId",
  "startDate",
  "managerId",
  "avatar",
];

/** The employee's own fields, as the panel shows them; Settings lists them as built-in. */
const BUILT_IN_FIELDS: FieldDescription[] = [
  { name: "department", label: "Department", kind: "choice" },
  { name: "employmentTerms", label: "Employment terms", kind: "choice" },
  { name: "firstName", label: "First name", kind: "text" },
  { name: "jobTitle", label: "Job title", kind: "text" },
  { name: "location", label: "Location", kind: "choice" },
  { name: "manager", label: "Manager", kind: "person" },
  { name: "startDate", label: "Start date", kind: "date" },
  { name: "email", label: "Work email", kind: "text" },
];

/**
 * The employee as a record type that keeps history: the id history keeps, and how core finds
 * employees and their subjects, each employee being their own. `recordHistory` and
 * `Employee.history` both read through it, so one rule covers both. A process may run on an
 * employee, starting on their first employment's `startDate` or a custom date field.
 */
export function employeeRecordType(orm: Orm): RecordTypeRegistration {
  return {
    graphqlType: "Employee",
    canonicalId: parseUuid,
    subjectsOf: async (ids) => {
      const employees = await employeeRepository(orm).findByIds(ids);
      return new Map(employees.map(({ id }) => [id, id]));
    },
    subjectOf: (id) => id,
    loadRecords: async (ids) => {
      const employees = await employeeRepository(orm).findByIds(ids);
      return new Map(employees.map((employee) => [employee.id, employee]));
    },
    permissions: { object: "employee", editableFields: EDITABLE_FIELDS },
    references: { manager: "employee", document: "document", documentCategory: "document" },
    // The history of a person's own working week and terms follows the scopes that read them elsewhere.
    hiddenFields: async (ctx, recordIds, subjects) => {
      const workingWeek = await ctx.recordScope("working_pattern", "read");
      const terms = await ctx.recordScope("terms", "read");
      const showsTerms = isInRecordScope(terms, "public");
      return new Map(
        recordIds.map((recordId) => {
          const subject = subjects?.get(recordId) ?? recordId;
          const hidden = new Set<string>();
          if (!isInRecordScope(workingWeek, subject)) hidden.add("workingWeek");
          if (!showsTerms) hidden.add("terms");
          return [recordId, hidden];
        }),
      );
    },
    customFields: {
      label: "People",
      builtInFields: BUILT_IN_FIELDS,
      hasList: true,
      read: (db, ids) =>
        employeeFieldValuesRepository(db).find(ids.flatMap((id) => parseUuid(id) ?? [])),
      column: employees.fields,
    },
    processes: {
      readSubjects: async (tx, ids) => {
        const employees = await employeeRepository(tx).findByIds(
          ids.flatMap((id) => parseUuid(id) ?? []),
        );
        return new Map(employees.map(({ id }) => [id, id]));
      },
      // Custom fields add their date fields to these; core merges them in.
      dateFields: ["startDate"],
      findByDateBetween: async (tx, { field, from, until, recordIds }) => {
        const ids = recordIds?.flatMap((id) => parseUuid(id) ?? []);
        // Holds back employee writes, which lock employments first, so a targeted read and what
        // the run reads next agree; a process lock taken before it orders like a reset's.
        if (ids) await employmentRepository(tx).lockForReads();
        return field === "startDate"
          ? employmentRepository(tx).findStartingBetween(from, until, ids)
          : employeeFieldValuesRepository(tx).findDatesBetween(field, { from, until, ids });
      },
    },
  };
}
