import { useQuery } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Link, useNavigate, useSearch } from "@getbroccoli/web-sdk/router";
import { Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";

import { ExpenseFormDocument } from "../__generated__/graphql";
import {
  allowedSearch,
  type ExpensesSearch,
  expensesSearch,
  isEveryonesTab,
} from "../expensesSearch";
import { canPayClaims } from "../financeAccess";
import { t } from "../i18n";
import { ClaimedExpenses } from "../Management/ClaimedExpenses";
import { EveryonesClaims } from "../Management/EveryonesClaims";
import { claimFiltersOf } from "../managementSearch";

import { MyClaims } from "./MyClaims";
import { MyExpenses } from "./MyExpenses";
import { OwnTotals } from "./OwnTotals";

const OWN_TABS = ["expenses", "claims"] as const;
const EVERYONES_TABS = ["everyones-claims", "everyones-expenses"] as const;

/** A person's own expenses and claims and, for who pays claims, everyone's: a tab each. */
export function ExpensesPage() {
  const canPay = canPayClaims(useViewer());
  // Read again: the router keeps a value the route's own reading dropped.
  const asked = expensesSearch(useSearch({ from: "/_authenticated/expenses" }));
  const search = allowedSearch(asked, canPay);
  const navigate = useNavigate({ from: "/expenses" });
  const { data: form } = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  const tab = search.tab ?? "expenses";
  const isEveryones = isEveryonesTab(tab);
  /** The address of a tab; the filters stay between everyone's two. */
  const searchOf = (next: (typeof tabs)[number]): ExpensesSearch => ({
    ...(next === "expenses" ? {} : { tab: next }),
    ...(isEveryonesTab(next) ? claimFiltersOf(search) : {}),
  });
  const tabs = canPay ? [...OWN_TABS, ...EVERYONES_TABS] : OWN_TABS;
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
        <p className="text-sm text-muted-foreground">
          {t(isEveryones ? "management.subtitle" : "expenses.subtitle")}
        </p>
        {form?.me?.actingAs && !isEveryones && (
          <p className="text-sm text-muted-foreground">{t("expenses.unclaimedPrivate")}</p>
        )}
      </header>
      <Tabs value={tab} className="pb-6">
        <div className="overflow-x-auto">
          <TabsList aria-label={t("expenses.title")} className="min-w-max">
            {tabs.map((one) => (
              <TabsTab
                key={one}
                ref={one === tab ? keepInSight : undefined}
                // Only from the keyboard: a tab that moves under the mouse loses its click.
                onFocus={({ currentTarget }) => {
                  if (currentTarget.matches(":focus-visible")) showTab(currentTarget);
                }}
                value={one}
                nativeButton={false}
                render={
                  <Link
                    to="/expenses"
                    search={searchOf(one)}
                    // My expenses has no search of its own, so it would be the current page on every tab.
                    activeOptions={{ exact: true, includeSearch: true }}
                  />
                }
              >
                {t(`expenses.tab.${one}`)}
              </TabsTab>
            ))}
          </TabsList>
        </div>
      </Tabs>
      {!isEveryones && <OwnTotals />}
      {tab === "everyones-claims" && (
        <EveryonesClaims
          search={search}
          onSearch={(next) => void navigate({ search: { ...next, tab } })}
        />
      )}
      {tab === "everyones-expenses" && <ClaimedExpenses {...page} />}
      {tab === "claims" && <MyClaims {...page} />}
      {tab === "expenses" && (
        <MyExpenses
          // Picked expenses belong to the page they were picked on.
          key={search.after}
          canRecord={form?.canRecordExpenses !== false}
          showAll={search.view === "all"}
          {...page}
        />
      )}
    </>
  );
}

/** Keeps the open tab in sight, also when the font widens the row or the screen turns. */
function keepInSight(tab: HTMLElement | null) {
  const row = tab?.parentElement;
  if (!tab || !row?.parentElement) return;
  const observer = new ResizeObserver(() => showTab(tab));
  observer.observe(row);
  observer.observe(row.parentElement);
  return () => observer.disconnect();
}

/** Scrolls the row of tabs only: scrollIntoView would also move the page. */
function showTab(tab: HTMLElement) {
  const strip = tab.parentElement?.parentElement;
  if (!strip) return;
  const seen = strip.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  strip.scrollLeft += Math.max(0, box.right - seen.right) || Math.min(0, box.left - seen.left);
}
