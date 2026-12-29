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
import { withReadableEndDate } from "./withReadableEndDate";

/** The employee fields a caller may change, by their input names; `avatar` has its own upload. */
const EDITABLE_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "jobTitle",
  "locationId",
  "departmentId",
  "startDate",
  "endDate",
  "managerId",
  "avatar",
];

/** The employee's own fields, as the panel shows them; Settings lists them as built-in. */
export const BUILT_IN_FIELDS: FieldDescription[] = [
  { name: "department", label: "Department", kind: "choice" },
  { name: "employmentTerms", label: "Employment terms", kind: "choice" },
  { name: "endDate", label: "End date", kind: "date" },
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
    subjectsOf: async (ids, tx) => {
      const employees = await employeeRepository(tx ?? orm).findByIds(ids);
      return new Map(employees.map(({ id }) => [id, id]));
    },
    subjectOf: (id) => id,
    loadRecords: async (ids) => {
      const employees = await employeeRepository(orm).findByIds(ids);
      return new Map(employees.map((employee) => [employee.id, employee]));
    },
    permissions: { object: "employee", editableFields: EDITABLE_FIELDS },
    references: {
      manager: "employee",
      document: "document",
      documentCategory: "document",
      documentFolder: "document",
      documentVisibility: "document",
    },
    omitsLinesAbout: "document",
    omitsHiddenChangesOf: ["endDate"],
    // A person's working week and terms name are both read under the working_pattern scope; the
    // folders a document moved between may be ones its readers do not see, so who may change
    // every ordinary document of theirs reads the names.
    hiddenFields: async (ctx, recordIds, subjects) => {
      const subjectOf = (recordId: string) => subjects?.get(recordId) ?? recordId;
      const [workingPattern, changesDocuments, readableEndDates] = await Promise.all([
        ctx.recordScope("working_pattern", "read"),
        ctx.recordScope("document", "update"),
        withReadableEndDate(ctx, orm, recordIds.map(subjectOf)),
      ]);
      return new Map(
        recordIds.map((recordId) => {
          const subject = subjectOf(recordId);
          const hidden = new Set<string>();
          if (!readableEndDates.has(subject)) hidden.add("endDate");
          if (!isInRecordScope(workingPattern, subject)) {
            hidden.add("workingWeek");
            hidden.add("terms");
          }
          if (!isInRecordScope(changesDocuments, subject)) hidden.add("documentFolder");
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
