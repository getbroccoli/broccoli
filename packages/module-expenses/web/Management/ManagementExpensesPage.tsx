import { useQuery } from "@getbroccoli/web-sdk/data";
import { notFound, useNavigate, useSearch } from "@getbroccoli/web-sdk/router";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";

import { ExpenseClaimsDocument } from "../__generated__/graphql";
import { canPayClaims } from "../financeAccess";
import { t } from "../i18n";
import {
  claimFiltersOf,
  type ClaimFilterSearch,
  managementSearch,
  type ManagementSearch,
} from "../managementSearch";

import { claimQueryOf } from "./claimFilters";
import { ClaimedExpenses } from "./ClaimedExpenses";
import { ClaimList } from "./ClaimList";
import { ToPayTable } from "./ToPayTable";

/**
 * Finance's claims and expenses.
 * intended: Group and Sort stay out of scope. Columns stays. The expenses tab has no export.
 */
export function ManagementExpensesPage() {
  const viewer = useViewer();
  // A direct address without Finance, Admin or Owner is not this page.
  if (!canPayClaims(viewer)) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
    throw notFound();
  }
  const search = managementSearch(useSearch({ from: "/_authenticated/management/expenses" }));
  const navigate = useNavigate();
  const tab = search.tab ?? "claims";
  const view = search.view ?? "to_pay";
  const filters = claimFiltersOf(search);
  const toPay = useQuery(ExpenseClaimsDocument, {
    variables: claimQueryOf(search, "to_pay"),
    skip: tab !== "claims",
  });
  const waiting = toPay.data?.expenseClaims;
  const toPayCount = waiting && `${waiting.edges.length}${waiting.pageInfo.hasNextPage ? "+" : ""}`;

  const open = (next: ManagementSearch) =>
    void navigate({ to: "/management/expenses", search: next });
  const onSearch = (next: ClaimFilterSearch) =>
    open({
      ...(search.tab ? { tab: search.tab } : {}),
      ...(search.view ? { view: search.view } : {}),
      ...next,
    });
  const onView = (next: "to_pay" | "all" | "paid") =>
    open({ ...filters, ...(next === "to_pay" ? {} : { view: next }) });
  const onAfter = (after: string | undefined) => open({ ...search, after });

  return (
    <>
      <header className="flex flex-col gap-1 pb-6">
        <title>{`${t("expenses.title")} · ${t("app.name")}`}</title>
        <h1
          tabIndex={-1}
          className="text-[26px] leading-tight font-semibold tracking-tight outline-none"
        >
          {t("expenses.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("management.subtitle")}</p>
      </header>
      <Tabs
        value={tab}
        onValueChange={(next) =>
          open(
            next === "expenses"
              ? { tab: "expenses", ...filters }
              : { ...filters, ...(search.view ? { view: search.view } : {}) },
          )
        }
        className="pb-6"
      >
        <TabsList aria-label={t("expenses.title")}>
          <TabsTab value="claims">{t("management.tab.claims")}</TabsTab>
          <TabsTab value="expenses">{t("management.tab.expenses")}</TabsTab>
        </TabsList>
      </Tabs>
      {tab === "expenses" ? (
        <ClaimedExpenses after={search.after} onAfter={onAfter} />
      ) : view === "to_pay" ? (
        <ToPayTable
          // Picked claims belong to the page they were picked on.
          key={search.after}
          search={search}
          toPayCount={toPayCount}
          onView={onView}
          onSearch={onSearch}
          onAfter={onAfter}
        />
      ) : (
        <ClaimList
          view={view}
          search={search}
          toPayCount={toPayCount}
          onView={onView}
          onSearch={onSearch}
          onAfter={onAfter}
        />
      )}
    </>
  );
}
