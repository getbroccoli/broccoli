import type { FragmentType } from "@apollo/client";
import { useFragment } from "@apollo/client/react";
import type { DataTableColumn } from "@getbroccoli/web-sdk/ui";

import {
  ImportReviewColumns_ImportEmployeeFragmentDoc,
  type ImportReviewColumns_ImportEmployeeFragment,
} from "@/__generated__/graphql";
import { type SortKey } from "@/features/employees";
import { t } from "@/i18n";

import { EmployeeMenu } from "./EmployeeMenu";
import { employeeNameOf } from "./employeeFields";
import { EmployeeValueCell } from "./EmployeeValueCell";
import { ImportPersonCell } from "./ImportPersonCell";
import { LeftOutCell } from "./LeftOutCell";
import { ManagerCell } from "./ManagerCell";
import { SourceStack } from "./SourceStack";

/** A row of the review: one import employee, from one source or more. */
export type ImportReviewRow = ImportReviewColumns_ImportEmployeeFragment;

/** Columns fit their values, up to a limit. The email takes the room left and shortens first, except on small screens, where the table scrolls sideways anyway. Resizing a column fixes the layout, which ignores limits, so the email then needs a width of its own. */
export const IMPORT_REVIEW_COLUMNS: DataTableColumn<ImportReviewRow, SortKey>[] = [
  {
    id: "person",
    header: t("setup.review.column.person"),
    sortKey: "name",
    className: "w-48 max-w-48 px-3 sm:w-60 sm:max-w-72",
    cell: (employee) => (
      <LeftOutCell leftOut={employee.leftOut}>
        <ImportPersonCell employee={employee} />
      </LeftOutCell>
    ),
  },
  {
    id: "email",
    header: t("setup.review.column.email"),
    sortKey: "email",
    className: "w-full max-w-0 min-w-64 px-3 in-[.table-fixed]:w-64 xl:min-w-44",
    cell: (employee) => (
      <LeftOutCell leftOut={employee.leftOut}>
        <EmployeeValueCell
          employeeId={employee.id}
          employeeName={nameOf(employee)}
          field="email"
          value={employee.email}
          missing={employee.incompleteReason === "EMAIL"}
        />
      </LeftOutCell>
    ),
  },
  {
    id: "jobTitle",
    header: t("setup.review.column.jobTitle"),
    className: "w-36 max-w-60 px-3",
    cell: (employee) => (
      <LeftOutCell leftOut={employee.leftOut}>
        <EmployeeValueCell
          employeeId={employee.id}
          employeeName={nameOf(employee)}
          field="jobTitle"
          value={employee.jobTitle}
        />
      </LeftOutCell>
    ),
  },
  {
    id: "location",
    header: t("setup.review.column.location"),
    className: "w-20 max-w-52 px-3",
    cell: (employee) => (
      <LeftOutCell leftOut={employee.leftOut}>
        <EmployeeValueCell
          employeeId={employee.id}
          employeeName={nameOf(employee)}
          field="location"
          value={employee.location}
        />
      </LeftOutCell>
    ),
  },
  {
    id: "manager",
    header: t("setup.review.column.manager"),
    className: "w-28 max-w-52 px-3",
    cell: (employee) => (
      <LeftOutCell leftOut={employee.leftOut}>
        <ManagerCell
          employeeId={employee.id}
          employeeName={nameOf(employee)}
          manager={employee.manager}
        />
      </LeftOutCell>
    ),
  },
  {
    id: "startDate",
    header: t("setup.review.column.startDate"),
    sortKey: "startDate",
    className: "w-26 px-3",
    cell: (employee) => (
      <LeftOutCell leftOut={employee.leftOut}>
        <EmployeeValueCell
          employeeId={employee.id}
          employeeName={nameOf(employee)}
          field="startDate"
          value={employee.startDate}
        />
      </LeftOutCell>
    ),
  },
  {
    id: "sources",
    header: t("setup.review.column.sources"),
    className: "w-20 px-3",
    cell: (employee) => (
      <LeftOutCell leftOut={employee.leftOut}>
        <SourceStack sources={sourcesOf(employee)} />
      </LeftOutCell>
    ),
  },
  {
    id: "menu",
    header: "",
    className: "w-14 px-3",
    cell: (employee) => (
      <EmployeeMenu
        employeeId={employee.id}
        employeeName={nameOf(employee)}
        leftOut={employee.leftOut}
      />
    ),
  },
];

/**
 * Reads the table's fragment for the import employees a query returned. Undefined while
 * the first page loads, so the table shows its skeleton.
 */
export function useImportReviewRows(
  employees: FragmentType<ImportReviewColumns_ImportEmployeeFragment>[] | undefined,
): ImportReviewRow[] | undefined {
  const { data, complete } = useFragment({
    fragment: ImportReviewColumns_ImportEmployeeFragmentDoc,
    // The document also holds the fragments of the cells it spreads.
    fragmentName: "ImportReviewColumns_importEmployee",
    from: employees ?? [],
  });
  return employees && complete ? data : undefined;
}

function nameOf({ firstName, lastName }: ImportReviewRow): string {
  return employeeNameOf(firstName.value, lastName.value);
}

/** The distinct sources of the import employee's records, in their order. */
function sourcesOf({ records }: ImportReviewRow) {
  return [...new Map(records.map(({ source }) => [source.id, source])).values()];
}
