import { useState } from "react";
import type { FragmentType } from "@apollo/client";
import { useFragment } from "@apollo/client/react";
import { isFieldShown } from "@getbroccoli/sdk/customFields";
import { formatCalendarDate } from "@getbroccoli/web-sdk/format";
import type { DataTableColumn } from "@getbroccoli/web-sdk/ui";

import {
  EmployeeColumns_EmployeeFragmentDoc,
  type EmployeeColumns_EmployeeFragment,
  type PeopleCustomFieldsQuery,
} from "@/__generated__/graphql";
import { SignInCell } from "@/features/invites";
import { t } from "@/i18n";

import { CustomFieldPersonName } from "./CustomFieldPersonName";
import { DepartmentChip } from "./DepartmentChip";
import { type DepartmentColour } from "./departmentColour";
import { customRecordFields } from "./EmployeePanel/customFieldDescription";
import type { PeopleSortKey } from "./employeeListSearch";
import { EmployeeNameCell } from "./EmployeeNameCell";

/** A row of the employee table: the fields of the `EmployeeColumns_employee` fragment. */
export type EmployeeRow = EmployeeColumns_EmployeeFragment;

/**
 * The directory's columns, built from every department's colour so a department's chip matches
 * its filter; then who can sign in, when shown, and the listed custom fields.
 */
export function employeeColumns(
  departmentColourById: ReadonlyMap<string, DepartmentColour>,
  showSignIn: boolean,
  listed: readonly ListedCustomField[],
  namesLoading: boolean,
): DataTableColumn<EmployeeRow, PeopleSortKey>[] {
  return [
    ...builtInColumns(departmentColourById),
    ...(showSignIn ? [SIGN_IN_COLUMN] : []),
    ...listed.map((field) => customFieldColumn(field, namesLoading)),
  ];
}

function builtInColumns(
  departmentColourById: ReadonlyMap<string, DepartmentColour>,
): DataTableColumn<EmployeeRow, PeopleSortKey>[] {
  return [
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
      cell: ({ email }) =>
        email ? (
          <a
            href={`mailto:${email}`}
            className="block truncate text-muted-foreground hover:text-foreground hover:underline"
          >
            {email}
          </a>
        ) : (
          EMPTY_VALUE
        ),
    },
    {
      id: "jobTitle",
      header: t("people.column.jobTitle"),
      className: "min-w-40 max-w-[240px] truncate",
      cell: ({ jobTitle }) => jobTitle,
    },
    {
      id: "department",
      header: t("people.column.department"),
      className: "min-w-36 max-w-[200px] truncate",
      cell: ({ department }) =>
        department ? (
          <DepartmentChip
            department={department}
            colour={departmentColourById.get(department.id)}
          />
        ) : (
          EMPTY_VALUE
        ),
    },
    {
      id: "manager",
      header: t("people.column.manager"),
      className: "min-w-36 max-w-[200px] truncate",
      cell: ({ manager }) => (manager ? `${manager.firstName} ${manager.lastName}` : EMPTY_VALUE),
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
}

/** Whether each person can sign in; only admins see it. */
const SIGN_IN_COLUMN: DataTableColumn<EmployeeRow, PeopleSortKey> = {
  id: "signIn",
  header: t("people.column.signIn"),
  cell: ({ signInStatus }) => <SignInCell status={signInStatus} />,
};

/** A custom field People may show as a column. */
export type ListedCustomField = PeopleCustomFieldsQuery["customFields"][number];

/**
 * A custom field's column, after the built-in ones: sorted by the field, each value as the
 * person's panel shows it; `namesLoading` while the names of the people it holds load.
 */
function customFieldColumn(
  field: ListedCustomField,
  namesLoading: boolean,
): DataTableColumn<EmployeeRow, PeopleSortKey> {
  const { format } = customRecordFields([field])[0]!;
  return {
    id: field.id,
    header: field.label,
    sortKey: field.id,
    className: "min-w-32 max-w-[240px] truncate",
    cell: ({ fields }) => {
      const values = Object.fromEntries(
        fields.map(({ field, valueJson }) => [field.id, valueJson]),
      );
      const value = values[field.id];
      // A field its rule hides for this person keeps its column, with an empty cell.
      if (value === null || value === undefined || !isFieldShown(field, values)) return EMPTY_VALUE;
      const text = `${value as string | number | boolean}`;
      return field.type === "PERSON" ? (
        <CustomFieldPersonName id={text} loading={namesLoading} />
      ) : (
        format(text)
      );
    },
  };
}

const EMPTY_VALUE = <span className="text-muted-foreground">—</span>;

/**
 * Reads the table's fragment for the employees a query returned. Undefined while the
 * first page loads, so the table shows its skeleton.
 */
export function useEmployeeRows(
  employees: (FragmentType<EmployeeColumns_EmployeeFragment> & { id: string })[] | undefined,
): EmployeeRow[] | undefined {
  const { data, complete } = useFragment({
    fragment: EmployeeColumns_EmployeeFragmentDoc,
    // The document also holds the name cell's fragment it spreads.
    fragmentName: "EmployeeColumns_employee",
    from: employees ?? [],
  });
  // A live edit evicts the person's fields until their page has loaded again.
  const [last, setLast] = useState<EmployeeRow[]>();
  if (!employees) {
    if (last) setLast(undefined);
    return undefined;
  }
  if (complete) {
    if (last !== data) setLast(data);
    return data;
  }
  return last?.length === employees.length && last.every((row, i) => row.id === employees[i]?.id)
    ? last
    : undefined;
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
