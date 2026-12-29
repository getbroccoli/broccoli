import { useRecordExports } from "@getbroccoli/web-sdk/records";
import { toast } from "sonner";

import { EmployeeIdsDocument, type EmployeesQueryVariables } from "@/__generated__/graphql";
import { useReadQuery } from "@/apollo";
import { ExportCsvItem } from "@/features/records";
import { t } from "@/i18n";

/** The most records one export takes, and the longest page of people. */
const MAX_PEOPLE = 10_000;

/** People's exports, of everyone the list matches in its order: the "…" menu's items and the open panel. */
export function usePeopleExports(
  { filter, orderBy }: EmployeesQueryVariables,
  /** False while the list shows another query's rows, or none the viewer may read. */
  offered: boolean,
) {
  const readQuery = useReadQuery();
  const readRecords = async () => {
    const { data } = await readQuery({
      query: EmployeeIdsDocument,
      variables: { filter, orderBy, first: MAX_PEOPLE },
      // Only the export needs these ids, as they are now.
      fetchPolicy: "no-cache",
    });
    // shortcut: an export names people by id, so more than one page is refused, until it takes People's filter.
    if (data!.employees.pageInfo.hasNextPage) {
      toast.error(t("people.export.tooMany"));
      return null;
    }
    return { recordIds: data!.employees.edges.map(({ node }) => node.id) };
  };
  const { menuItems, panel } = useRecordExports({
    recordType: offered ? "EMPLOYEE" : undefined,
    words: { one: t("people.export.person"), other: t("people.export.people") },
    readRecords,
  });
  return {
    menu: offered && (
      <>
        <ExportCsvItem
          readRequest={async () => {
            const records = await readRecords();
            return records && { format: "employees.csv", ...records };
          }}
        />
        {menuItems}
      </>
    ),
    panel,
  };
}
