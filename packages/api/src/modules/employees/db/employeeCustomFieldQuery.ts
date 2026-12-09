import { type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { type KeysetColumn, nullsLast } from "@getbroccoli/sdk/db";
import { inRecordScope, type RecordScope } from "@getbroccoli/sdk/security";

import type { CustomField, CustomFieldCondition } from "../../../core/customFields";
import { employees } from "./employeesTable";

/** What a page of employees asks of their custom fields: filters that must all match, and the field it sorts by. */
export interface EmployeeCustomQuery {
  conditions: readonly CustomFieldCondition[];
  /** Null unless the order is `CUSTOM_FIELD`. */
  sortField: CustomField | null;
}

// The employee a person field names, apart from the employee listed.
const PERSON = "custom_field_person";
const person = alias(employees, PERSON);
// An alias renders as its name alone, so a subquery names the table it stands for.
const personTable = sql`${employees} as ${sql.identifier(PERSON)}`;

/** Employees matching a condition; values compare as JSON, so `false`, `0` and `0.0` are values, and equal. */
export function customFieldCondition(condition: CustomFieldCondition): SQL {
  const empty = isEmpty(condition.field);
  if ("equals" in condition) {
    // A person who no longer exists reads as empty, so their id matches nobody.
    const held = condition.field.type === "person" ? sql` and not (${empty})` : sql``;
    return sql`${jsonOf(condition.field)} = ${JSON.stringify(condition.equals)}::jsonb${held}`;
  }
  return condition.isEmpty ? empty : sql`not (${empty})`;
}

/**
 * The sort columns of a field by its type, empty values last: a choice by its options' positions,
 * a person by the name of someone the caller may read, as text otherwise ignoring case.
 */
export function customFieldSortColumns(
  field: CustomField,
  descending: boolean,
  scope: RecordScope,
): KeysetColumn[] {
  const text = textOf(field);
  switch (field.type) {
    case "number":
      return nullsLast(sql`(${jsonOf(field)})::float8`, descending, sql`0::float8`);
    case "boolean":
      return nullsLast(sql`(${jsonOf(field)})::boolean`, descending, sql`false`);
    case "choice":
      return nullsLast(optionPosition(field, text), descending, sql`0::float8`);
    case "date":
      // "YYYY-MM-DD" sorts as the date does.
      return nullsLast(text, descending);
    case "text":
      return nullsLast(sql`lower(${text})`, descending);
    case "person":
      return nullsLast(sql`(${readablePersonName(text, scope)})`, descending);
  }
}

function jsonOf(field: CustomField): SQL {
  return sql`(${employees.fields} -> ${field.id}::text)`;
}

function textOf(field: CustomField): SQL {
  return sql`(${employees.fields} ->> ${field.id}::text)`;
}

/** No value, or a person who no longer exists, as readers see them. */
function isEmpty(field: CustomField): SQL {
  if (field.type !== "person") return sql`${jsonOf(field)} is null`;
  return sql`not exists (select 1 from ${personTable} where ${person.id} = ${textOf(field)}::uuid)`;
}

// One bound value however many options a field has, as a cursor's page repeats it per column.
function optionPosition(field: CustomField, text: SQL): SQL {
  const positions = Object.fromEntries(field.options.map(({ id, position }) => [id, position]));
  return sql`((${JSON.stringify(positions)}::jsonb ->> ${text})::float8)`;
}

function readablePersonName(text: SQL, scope: RecordScope): SQL {
  return sql`select lower(${person.firstName}) || ' ' || lower(${person.lastName}) from ${personTable} where ${person.id} = ${text}::uuid and ${inRecordScope(scope, person.id)}`;
}
