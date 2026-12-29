import { useQuery } from "@getbroccoli/web-sdk/data";

import { ExpenseClaimsDocument } from "../__generated__/graphql";
import { claimFiltersOf, type ClaimFilterSearch, type ManagementSearch } from "../managementSearch";

import { claimQueryOf } from "./claimFilters";
import { ClaimList } from "./ClaimList";
import { ToPayTable } from "./ToPayTable";

type Props = {
  search: ManagementSearch;
  onSearch: (next: ManagementSearch) => void;
};

/**
 * Everyone's claims, open on the ones to pay.
 * intended: Group and Sort stay out of scope. Columns stays.
 */
export function EveryonesClaims({ search, onSearch }: Props) {
  const view = search.view ?? "to_pay";
  const toPay = useQuery(ExpenseClaimsDocument, { variables: claimQueryOf(search, "to_pay") });
  const waiting = toPay.data?.expenseClaims;
  const list = {
    search,
    toPayCount: waiting && `${waiting.edges.length}${waiting.pageInfo.hasNextPage ? "+" : ""}`,
    onView: (next: "to_pay" | "all" | "paid") =>
      onSearch({ ...claimFiltersOf(search), ...(next === "to_pay" ? {} : { view: next }) }),
    onSearch: (next: ClaimFilterSearch) =>
      onSearch({ ...(search.view ? { view: search.view } : {}), ...next }),
    onAfter: (after: string | undefined) => onSearch({ ...search, after }),
  };

  return view === "to_pay" ? (
    // Picked claims belong to the page they were picked on.
    <ToPayTable key={search.after} {...list} />
  ) : (
    <ClaimList view={view} {...list} />
  );
}
