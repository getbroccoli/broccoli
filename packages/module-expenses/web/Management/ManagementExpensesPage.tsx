import { useQuery } from "@getbroccoli/web-sdk/data";
import { notFound, useNavigate, useSearch } from "@getbroccoli/web-sdk/router";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";

import { ExpenseClaimsDocument } from "../__generated__/graphql";
import { canPayClaims } from "../financeAccess";
import { t } from "../i18n";
import type { ManagementSearch } from "../managementSearch";

import { ClaimedExpenses } from "./ClaimedExpenses";
import { ClaimList } from "./ClaimList";
import { ToPayTable } from "./ToPayTable";

// shortcut: the first 200 to-pay claims decide the view's count.
const PAGE = 200;

/**
 * Finance's claims and expenses.
 * intended: Export CSV, the filter, Group and Sort are out of scope. Columns stays.
 */
export function ManagementExpensesPage() {
  const viewer = useViewer();
  // A direct address without Finance, Admin or Owner is not this page.
  if (!canPayClaims(viewer)) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's not-found signal is a plain object.
    throw notFound();
  }
  const search: ManagementSearch = useSearch({ from: "/_authenticated/management/expenses" });
  const navigate = useNavigate();
  const tab = search.tab ?? "claims";
  const view = search.view ?? "to_pay";
  const toPay = useQuery(ExpenseClaimsDocument, {
    variables: { statuses: ["TO_PAY"], first: PAGE },
    skip: tab !== "claims",
  });
  const toPayCount = toPay.data?.expenseClaims.edges.length;

  const open = (next: ManagementSearch) =>
    void navigate({ to: "/management/expenses", search: next });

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
        onValueChange={(next) => open(next === "expenses" ? { tab: "expenses" } : {})}
        className="pb-6"
      >
        <TabsList aria-label={t("expenses.title")}>
          <TabsTab value="claims">{t("management.tab.claims")}</TabsTab>
          <TabsTab value="expenses">{t("management.tab.expenses")}</TabsTab>
        </TabsList>
      </Tabs>
      {tab === "expenses" ? (
        <ClaimedExpenses />
      ) : view === "to_pay" ? (
        <ToPayTable
          toPayCount={toPayCount}
          onView={(next) => open(next === "to_pay" ? {} : { view: next })}
        />
      ) : (
        <ClaimList
          view={view}
          toPayCount={toPayCount}
          onView={(next) => open(next === "to_pay" ? {} : { view: next })}
        />
      )}
    </>
  );
}
