import type { FragmentType } from "@apollo/client";
import { useFragment } from "@apollo/client/react";
import { useCache, useQuery } from "@broccoli/web-sdk/data";
import { formatCalendarDate } from "@broccoli/web-sdk/format";
import type { DataTableColumn } from "@broccoli/web-sdk/ui";

import {
  CustomFieldPersonDocument,
  EmployeeColumns_EmployeeFragmentDoc,
  type EmployeeColumns_EmployeeFragment,
  type PeopleCustomFieldsQuery,
} from "@/__generated__/graphql";
import { SignInCell } from "@/features/invites";
import { t } from "@/i18n";

import { cachedEmployeeName } from "./cache";
import { customRecordFields } from "./EmployeePanel/customFieldDescription";
import type { PeopleSortKey } from "./employeeListSearch";
import { EmployeeNameCell } from "./EmployeeNameCell";

/** A row of the employee table: the fields of the `EmployeeColumns_employee` fragment. */
export type EmployeeRow = EmployeeColumns_EmployeeFragment;

export const EMPLOYEE_COLUMNS: DataTableColumn<EmployeeRow, PeopleSortKey>[] = [
  {
    id: "name",
    header: t("people.column.name"),
    sortKey: "name",
    className: "w-40 min-w-40 max-w-40 md:w-[220px] md:min-w-[220px] md:max-w-[220px]",
    cell: (employee) => <EmployeeNameCell employee={employee} />,
  },
  {
    id: "email",
    header: t("people.column.email"),
    sortKey: "email",
    className: "min-w-48 max-w-[280px]",
    cell: ({ email }) => (
      <a
        href={`mailto:${email}`}
        className="block truncate text-muted-foreground hover:text-foreground hover:underline"
      >
        {email}
      </a>
    ),
  },
  {
    id: "jobTitle",
    header: t("people.column.jobTitle"),
    className: "min-w-40 max-w-[240px] truncate",
    cell: ({ jobTitle }) => jobTitle,
  },
  {
    id: "startDate",
    header: t("people.column.startDate"),
    sortKey: "startDate",
    cell: ({ startDate }) =>
      startDate ? (
        <span className="text-foreground/80 tabular-nums">{formatCalendarDate(startDate)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
];

/** Whether each person can sign in; only admins see it. */
export const SIGN_IN_COLUMN: DataTableColumn<EmployeeRow, PeopleSortKey> = {
  id: "signIn",
  header: t("people.column.signIn"),
  cell: ({ signInStatus }) => <SignInCell status={signInStatus} />,
};

/** A custom field People may show as a column. */
export type ListedCustomField = PeopleCustomFieldsQuery["customFields"][number];

/** A custom field's column, after the built-in ones: sorted by the field, each value as the person's panel shows it. */
export function customFieldColumn(
  field: ListedCustomField,
): DataTableColumn<EmployeeRow, PeopleSortKey> {
  const { format } = customRecordFields([field])[0]!;
  return {
    id: field.id,
    header: field.label,
    sortKey: field.id,
    className: "min-w-32 max-w-[240px] truncate",
    cell: ({ fields }) => {
      const value = fields.find((reading) => reading.field.id === field.id)?.valueJson;
      if (value === null || value === undefined) return EMPTY_VALUE;
      const text = String(value as string | number | boolean);
      return field.type === "PERSON" ? <PersonName id={text} /> : format(text);
    },
  };
}

const EMPTY_VALUE = <span className="text-muted-foreground">—</span>;

/** A person a custom field holds, by name once loaded, as the person's panel shows them. */
function PersonName({ id }: { id: string }) {
  const cachedName = cachedEmployeeName(useCache(), id);
  // shortcut: one read per person the page names who isn't cached, such as someone on another
  // page; read them in one query when lists show person columns widely.
  const { data } = useQuery(CustomFieldPersonDocument, { variables: { id }, skip: !!cachedName });
  const person = data?.employee;
  return cachedName ?? (person ? `${person.firstName} ${person.lastName}` : id);
}

/**
 * Reads the table's fragment for the employees a query returned. Undefined while the
 * first page loads, so the table shows its skeleton.
 */
export function useEmployeeRows(
  employees: FragmentType<EmployeeColumns_EmployeeFragment>[] | undefined,
): EmployeeRow[] | undefined {
  const { data, complete } = useFragment({
    fragment: EmployeeColumns_EmployeeFragmentDoc,
    // The document also holds the name cell's fragment it spreads.
    fragmentName: "EmployeeColumns_employee",
    from: employees ?? [],
  });
  return employees && complete ? data : undefined;
}

/** The rows the cache holds now for these ids; people it no longer holds are left out. */
export function useCachedEmployeeRows(ids: ReadonlySet<string>): EmployeeRow[] {
  const { data } = useFragment({
    fragment: EmployeeColumns_EmployeeFragmentDoc,
    fragmentName: "EmployeeColumns_employee",
    from: [...ids].map((id) => ({ __typename: "Employee" as const, id })),
  });
  // A person the cache no longer holds reads as a partial object.
  return data.filter((row) => row?.id && row.firstName) as EmployeeRow[];
}
