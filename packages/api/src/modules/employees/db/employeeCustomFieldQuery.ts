import { type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { type KeysetColumn, nullsLast } from "@getbroccoli/sdk/db";
import {
  type FieldKind,
  optionPosition,
  type RecordCondition,
  recordConditionSql,
} from "@getbroccoli/sdk/records";
import { inRecordScope, type RecordScope } from "@getbroccoli/sdk/security";

import type { CustomField } from "../../../core/customFields";
import { employees } from "./employeesTable";

// The employee a person field names, apart from the employee listed.
const PERSON = "custom_field_person";
const person = alias(employees, PERSON);
// An alias renders as its name alone, so a subquery names the table it stands for.
const personTable = sql`${employees} as ${sql.identifier(PERSON)}`;

/** A checked condition on a custom field. References to deleted people count as empty. */
export function customFieldCondition(kind: FieldKind, condition: RecordCondition): SQL | undefined {
  const text = textOf(condition.field);
  if (kind === "person") {
    if ("isEmpty" in condition || "notIn" in condition) {
      const existing = sql`(select ${person.id} from ${personTable} where ${person.id} = ${text}::uuid)`;
      return recordConditionSql(existing, kind, condition);
    }
    const matches = recordConditionSql(sql`${person.id}`, kind, condition);
    return sql`${text}::uuid in (select ${person.id} from ${personTable} where ${matches})`;
  }
  return recordConditionSql(kind === "boolean" ? sql`(${text})::boolean` : text, kind, condition);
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
  const text = textOf(field.id);
  switch (field.type) {
    case "number":
      return nullsLast(sql`(${jsonOf(field)})::float8`, descending, sql`0::float8`);
    case "boolean":
      return nullsLast(sql`(${jsonOf(field)})::boolean`, descending, sql`false`);
    case "choice":
      return nullsLast(optionPosition(field.options, text), descending, sql`0::float8`);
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

function textOf(name: string): SQL {
  return sql`(${employees.fields} ->> ${name}::text)`;
}

function readablePersonName(text: SQL, scope: RecordScope): SQL {
  return sql`select lower(${person.firstName}) || ' ' || lower(${person.lastName}) from ${personTable} where ${person.id} = ${text}::uuid and ${inRecordScope(scope, person.id)}`;
}
