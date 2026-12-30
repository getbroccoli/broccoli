import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

import { type KeysetOrder, keysetOrder, keysetText, nullsLast } from "@getbroccoli/sdk/db";
import type { RecordScope } from "@getbroccoli/sdk/security";

import type { CustomField } from "../../../core/customFields";
import type { EmployeeOrder, EmployeeOrderField } from "../domain";
import { customFieldSortColumns } from "./employeeCustomFieldQuery";
import { employees } from "./employeesTable";
import { firstEmploymentOf } from "./employmentRepository";
import { employments } from "./employmentsTable";

/**
 * The sort values of an employee in each order, as `findPage` returns them; a `CUSTOM_FIELD`
 * order's start with the field's id, so a cursor sorted by another field is refused.
 */
export function employeeSortValues(
  sortField: CustomField | null,
): Record<EmployeeOrderField, z.ZodType<unknown[]>> {
  return {
    NAME: z.tuple([keysetText, keysetText, z.uuid()]),
    EMAIL: z.tuple([z.boolean(), keysetText, z.uuid()]),
    START_DATE: z.tuple([z.boolean(), keysetText, z.uuid()]),
    CUSTOM_FIELD: sortField
      ? z.tuple([
          z.literal(sortField.id),
          z.boolean(),
          CUSTOM_SORT_VALUE[sortField.type],
          keysetText,
          keysetText,
          z.uuid(),
        ])
      : z.never(),
  };
}

const CUSTOM_SORT_VALUE: Record<CustomField["type"], z.ZodType> = {
  text: keysetText,
  date: keysetText,
  person: keysetText,
  number: z.number(),
  choice: z.number(),
  boolean: z.boolean(),
};

/** The sort columns of a page of employees in `order`, the id last. */
export function keysetColumns(
  { field, direction }: EmployeeOrder,
  sortField: CustomField | null,
  scope: RecordScope,
): KeysetOrder {
  const descending = direction === "DESC";
  const by = (expression: SQL) => ({ expression, descending });
  const id = sql`${employees.id}`;
  const name = [by(sql`lower(${employees.firstName})`), by(sql`lower(${employees.lastName})`)];
  switch (field) {
    case "NAME":
      return keysetOrder(name, id, descending);
    case "CUSTOM_FIELD":
      return keysetOrder(
        [...customFieldSortColumns(sortField!, descending, scope), ...name],
        id,
        descending,
      );
    case "EMAIL":
      return keysetOrder(nullsLast(sql`${employees.email}`, descending), id, descending);
    case "START_DATE":
      // As ISO text, whatever the DateStyle: it sorts like the date, and node-postgres
      // would turn a date into a JS Date.
      return keysetOrder(
        nullsLast(
          sql`to_char(${firstEmploymentOf(employees.id, employments.startDate)}, 'YYYY-MM-DD')`,
          descending,
        ),
        id,
        descending,
      );
  }
}
