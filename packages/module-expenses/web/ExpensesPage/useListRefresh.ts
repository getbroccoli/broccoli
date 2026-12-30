import { useReadRecordListsAgain } from "@getbroccoli/web-sdk/records";

import { ExpensesByIdsDocument, MyExpenseTotalsDocument } from "../__generated__/graphql";

/** Options for a mutation made in a dialog over My expenses, so the list behind it shows the change. */
export function useListRefresh() {
  return {
    update: useReadRecordListsAgain(),
    refetch: [ExpensesByIdsDocument, MyExpenseTotalsDocument],
  };
}
