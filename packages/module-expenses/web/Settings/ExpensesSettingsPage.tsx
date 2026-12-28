import { useQuery } from "@getbroccoli/web-sdk/data";
import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Link, useNavigate, useSearch } from "@getbroccoli/web-sdk/router";
import { Button, Skeleton, StatusPill, Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";
import { Plus } from "@phosphor-icons/react";
import { useState } from "react";

import {
  ExpenseCategoriesDocument,
  type ExpenseCategoryPartsFragment,
  ExpenseFormDocument,
} from "../__generated__/graphql";
import { type ExpensesSettingsSearch, expensesSettingsSearch } from "../expensesSettingsSearch";
import { t } from "../i18n";
import { keepTabInSight, showFocusedTab } from "../keepTabInSight";

import { CategorySheet } from "./CategorySheet";
import { ExpenseOptions } from "./ExpenseOptions";
import { ExportSettings } from "./ExportSettings";
import { ForeignTolerance } from "./ForeignTolerance";
import { LIMIT_ACTION_TEXT } from "./limitActionText";
import { MileageRates } from "./MileageRates";
import { PerDiemRates } from "./PerDiemRates";
import { ReceiptReadingSetting } from "./ReceiptReadingSetting";

const TABS = [
  { value: "options", label: "settings.expenses.tab.options" },
  { value: "categories", label: "settings.expenses.tab.categories" },
  { value: "mileage", label: "settings.expenses.tab.rates" },
  { value: "perDiem", label: "settings.perDiem.tab" },
  { value: "exports", label: "settings.exports.tab" },
] as const;

/** Null: a new category. */
type Editing = { category: ExpenseCategoryPartsFragment | null } | null;

/** The Expenses settings: options, categories, the mileage and per diem rates the company pays, and what exports write. */
export function ExpensesSettingsPage() {
  // Read again: the router keeps a value the route's own reading dropped.
  const search = expensesSettingsSearch(useSearch({ from: "/_authenticated/settings/expenses" }));
  const navigate = useNavigate({ from: "/settings/expenses" });
  const tab = search.tab ?? "options";
  const { data: form } = useQuery(ExpenseFormDocument, { fetchPolicy: "cache-first" });
  // As for Settings › Workspace › AI: Expenses settings alone don't allow it, nor does acting as someone else.
  const mayManageWorkspace = useViewer().operations.includes("MANAGE_WORKSPACE");
  const showsAi = mayManageWorkspace && form?.me?.actingAs === null;
  // Read here, not in the tab: a category saved after leaving the tab still refreshes the list.
  const { data, loading } = useQuery(ExpenseCategoriesDocument);

  return (
    <>
      {/* The settings frame shows the page's heading. */}
      <p className="pb-6 text-sm text-muted-foreground">{t("settings.expenses.subtitle")}</p>
      <Tabs
        value={tab}
        onValueChange={(next) => {
          const tab = typeof next === "string" ? next : "";
          void navigate({ search: searchOf(tab) });
        }}
        className="pb-6"
      >
        <div className="overflow-x-auto">
          <TabsList aria-label={t("settings.expenses.title")} className="min-w-max">
            {TABS.map(({ value, label }) => (
              <TabsTab
                key={value}
                ref={value === tab ? keepTabInSight : undefined}
                onFocus={showFocusedTab}
                value={value}
                nativeButton={false}
                render={<Link to="/settings/expenses" search={searchOf(value)} />}
              >
                {t(label)}
              </TabsTab>
            ))}
          </TabsList>
        </div>
      </Tabs>
      {tab === "options" ? (
        <div className="flex max-w-3xl flex-col gap-8">
          <ExpenseOptions />
          <ForeignTolerance />
          {showsAi && <ReceiptReadingSetting />}
        </div>
      ) : tab === "mileage" ? (
        <MileageRates />
      ) : tab === "perDiem" ? (
        <PerDiemRates />
      ) : tab === "exports" ? (
        <ExportSettings />
      ) : (
        <ExpenseCategories categories={data?.expenseCategories} loading={loading} />
      )}
    </>
  );
}

type CategoriesProps = {
  /** Undefined until the categories are read. */
  categories: readonly ExpenseCategoryPartsFragment[] | undefined;
  loading: boolean;
};

/** The categories, and the drawer over them; leaving the tab forgets which one was open. */
function ExpenseCategories({ categories, loading }: CategoriesProps) {
  const [editing, setEditing] = useState<Editing>(null);
  return (
    <>
      <section aria-labelledby="expense-categories" className="flex max-w-3xl flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="expense-categories" className="text-[15px] font-semibold">
            {t("settings.expenses.categories")}
          </h2>
          <Button variant="outline" size="sm" onClick={() => setEditing({ category: null })}>
            <Plus aria-hidden />
            {t("settings.expenses.add")}
          </Button>
        </div>
        {categories ? (
          <CategoryList categories={categories} onOpen={(category) => setEditing({ category })} />
        ) : loading ? (
          <Skeleton className="h-64 rounded-xl" />
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {t("settings.expenses.loadFailed")}
          </p>
        )}
      </section>
      {editing && <CategorySheet category={editing.category} onClose={() => setEditing(null)} />}
    </>
  );
}

type ListProps = {
  categories: readonly ExpenseCategoryPartsFragment[];
  onOpen: (category: ExpenseCategoryPartsFragment) => void;
};

function CategoryList({ categories, onOpen }: ListProps) {
  if (categories.length === 0) {
    return (
      <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
        {t("settings.expenses.empty")}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border rounded-xl border border-border">
      {categories.map((category) => (
        <li key={category.id}>
          <button
            type="button"
            onClick={() => onOpen(category)}
            className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
          >
            <span className="min-w-[8rem] flex-1">
              <span className="block font-medium break-words">{category.name}</span>
              {category.ledgerCode && (
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {t("settings.expenses.ledgerCode", { code: category.ledgerCode })}
                </span>
              )}
            </span>
            {(category.limit || !category.active) && (
              <span className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
                {category.limit && (
                  <span className="text-muted-foreground tabular-nums">
                    {t("settings.expenses.limit.summary", {
                      amount: formatMoneyValue(category.limit.amount),
                      basis: basisPhrase(category.limit.basis),
                    })}
                  </span>
                )}
                {category.limit && (
                  <StatusPill tone={category.limit.action === "BLOCK" ? "NEGATIVE" : "PENDING"}>
                    {LIMIT_ACTION_TEXT[category.limit.action].label}
                  </StatusPill>
                )}
                {!category.active && (
                  <StatusPill tone="NEUTRAL">{t("settings.expenses.off")}</StatusPill>
                )}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

function searchOf(tab: string): ExpensesSettingsSearch {
  if (tab === "mileage") return { tab: "mileage" };
  if (tab === "categories") return { tab: "categories" };
  if (tab === "perDiem") return { tab: "perDiem" };
  if (tab === "exports") return { tab: "exports" };
  return {};
}

function basisPhrase(basis: string): string {
  if (basis === "PER_PERSON") return t("settings.expenses.limit.basis.PER_PERSON");
  if (basis === "PER_DAY") return t("settings.expenses.limit.basis.PER_DAY");
  if (basis === "PER_MONTH") return t("settings.expenses.limit.basis.PER_MONTH");
  return t("settings.expenses.limit.basis.PER_EXPENSE");
}
