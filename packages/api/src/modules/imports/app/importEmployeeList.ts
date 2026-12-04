import { z } from "zod";

import type { KeysetQuery, KeysetRow, ListOrder } from "../../../core/pagination";
import type { EmployeeOrderField } from "../../employees";
import type { ImportEmployee } from "../domain";

type SortValue = string | boolean;

/** What the import review sorts by: an employee's orders but custom fields, which import employees don't hold. */
export type ImportOrderField = Exclude<EmployeeOrderField, "CUSTOM_FIELD">;

/** The sort values of an import employee in each order, the key last. */
export const IMPORT_EMPLOYEE_SORT_VALUES: Record<ImportOrderField, z.ZodType<SortValue[]>> = {
  NAME: z.tuple([z.string(), z.string(), z.string()]),
  EMAIL: z.tuple([z.boolean(), z.string(), z.string()]),
  START_DATE: z.tuple([z.boolean(), z.string(), z.string()]),
};

/** Import employees whose shown full name or email contains `search`, ignoring case. */
export function matchesSearch({ values }: ImportEmployee, search: string): boolean {
  const needle = search.toLowerCase();
  const fullName = `${values.firstName.value ?? ""} ${values.lastName.value ?? ""}`;
  return [fullName, values.email.value].some((value) => value?.toLowerCase().includes(needle));
}

/** Up to `limit` import employees after `after`, in `order`, with their sort values. */
export function pageImportEmployees(
  employees: readonly ImportEmployee[],
  { order, after, limit }: KeysetQuery<ImportOrderField, SortValue[]>,
): KeysetRow<ImportEmployee, SortValue[]>[] {
  const keyed = employees.map((node) => ({ node, values: sortValues(node, order) }));
  const sorted = keyed.toSorted((a, b) => compare(a.values, b.values, order));
  const start =
    after === null ? 0 : sorted.findIndex(({ values }) => compare(values, after, order) > 0);
  return start === -1 ? [] : sorted.slice(start, start + limit);
}

/** What the list sorts by, the key last; a missing email or start date carries `true` to sort last. */
function sortValues(
  { key, values }: ImportEmployee,
  { field }: ListOrder<ImportOrderField>,
): SortValue[] {
  switch (field) {
    case "NAME":
      return [
        values.firstName.value?.toLowerCase() ?? "",
        values.lastName.value?.toLowerCase() ?? "",
        key,
      ];
    case "EMAIL":
      return [values.email.value === null, values.email.value ?? "", key];
    case "START_DATE":
      return [values.startDate.value === null, values.startDate.value ?? "", key];
  }
}

/** Compares sort values in `order`; a missing value stays last in either direction. */
function compare(
  a: SortValue[],
  b: SortValue[],
  { field, direction }: ListOrder<ImportOrderField>,
): number {
  const missingLast = field === "NAME" ? 0 : Number(a[0]) - Number(b[0]);
  if (missingLast !== 0) {
    return missingLast;
  }
  const sign = direction === "DESC" ? -1 : 1;
  for (let index = field === "NAME" ? 0 : 1; index < a.length; index++) {
    const difference = String(a[index]).localeCompare(String(b[index]));
    if (difference !== 0) {
      return sign * difference;
    }
  }
  return 0;
}
