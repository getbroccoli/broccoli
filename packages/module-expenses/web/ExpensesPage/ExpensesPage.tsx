import { useQuery } from "@getbroccoli/web-sdk/data";
import { Link, useNavigate, useSearch } from "@getbroccoli/web-sdk/router";
import { Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";

import { ExpenseFormDocument } from "../__generated__/graphql";
import { expensesSearch } from "../expensesSearch";
import { t } from "../i18n";

import { MyClaims } from "./MyClaims";
import { MyExpenses } from "./MyExpenses";
import { OwnTotals } from "./OwnTotals";

/** A person's own expenses and the claims they sent, a tab each. */
export function ExpensesPage() {
  // Read again: the router keeps a value the route's own reading dropped.
  const search = expensesSearch(useSearch({ from: "/_authenticated/expenses" }));
  const navigate = useNavigate({ from: "/expenses" });
  const { data: form } = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  const canRecord = form?.canRecordExpenses !== false;
  const tab = search.tab ?? "expenses";
  const page = {
    after: search.after,
    onAfter: (after: string | undefined) => void navigate({ search: { ...search, after } }),
  };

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
        <p className="text-sm text-muted-foreground">{t("expenses.subtitle")}</p>
        {form?.me?.actingAs && (
          <p className="text-sm text-muted-foreground">{t("expenses.unclaimedPrivate")}</p>
        )}
      </header>
      <OwnTotals />
      <Tabs
        value={tab}
        onValueChange={(next) =>
          void navigate({ search: next === "claims" ? { tab: "claims" } : {} })
        }
        className="pb-6"
      >
        <TabsList aria-label={t("expenses.title")}>
          <TabsTab
            value="expenses"
            nativeButton={false}
            render={<Link to="/expenses" search={{}} />}
          >
            {t("expenses.tab.expenses")}
          </TabsTab>
          <TabsTab
            value="claims"
            nativeButton={false}
            render={<Link to="/expenses" search={{ tab: "claims" }} />}
          >
            {t("expenses.tab.claims")}
          </TabsTab>
        </TabsList>
      </Tabs>
      {tab === "claims" ? (
        <MyClaims {...page} />
      ) : (
        <MyExpenses
          // Picked expenses belong to the page they were picked on.
          key={search.after}
          canRecord={canRecord}
          showAll={search.view === "all"}
          {...page}
        />
      )}
    </>
  );
}
