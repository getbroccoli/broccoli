import { useQuery } from "@getbroccoli/web-sdk/data";
import { Link, useNavigate, useSearch } from "@getbroccoli/web-sdk/router";
import { Button, Skeleton, StatusPill, Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";
import { Plus } from "@phosphor-icons/react";
import { useState } from "react";

import {
  ExpenseCategoriesDocument,
  type ExpenseCategoryPartsFragment,
} from "../__generated__/graphql";
import type { ExpensesSettingsSearch } from "../expensesSettingsSearch";
import { t } from "../i18n";

import { CategorySheet } from "./CategorySheet";
import { ForeignTolerance } from "./ForeignTolerance";
import { MileageRates } from "./MileageRates";

/** Null: a new category. */
type Editing = { category: ExpenseCategoryPartsFragment | null } | null;

/** The Expenses settings: categories, and the mileage rates the company pays. */
export function ExpensesSettingsPage() {
  // Typed here, not by the app's router, so the module also checks on its own.
  const search: ExpensesSettingsSearch = useSearch({ from: "/_authenticated/settings/expenses" });
  const navigate = useNavigate({ from: "/settings/expenses" });
  const tab = search.tab ?? "categories";
  const { data, loading, error } = useQuery(ExpenseCategoriesDocument, {
    skip: tab !== "categories",
  });
  const [editing, setEditing] = useState<Editing>(null);
  const categories = data?.expenseCategories;

  return (
    <>
      {/* The settings frame shows the page's heading. */}
      <p className="pb-6 text-sm text-muted-foreground">{t("settings.expenses.subtitle")}</p>
      <Tabs
        value={tab}
        onValueChange={(next) =>
          void navigate({
            search:
              next === "categories" ? {} : { tab: next === "mileage" ? "mileage" : "options" },
          })
        }
        className="pb-6"
      >
        <TabsList aria-label={t("settings.expenses.title")}>
          <TabsTab
            value="options"
            nativeButton={false}
            render={<Link to="/settings/expenses" search={{ tab: "options" }} />}
          >
            {t("settings.expenses.tab.options")}
          </TabsTab>
          <TabsTab
            value="categories"
            nativeButton={false}
            render={<Link to="/settings/expenses" search={{}} />}
          >
            {t("settings.expenses.tab.categories")}
          </TabsTab>
          <TabsTab
            value="mileage"
            nativeButton={false}
            render={<Link to="/settings/expenses" search={{ tab: "mileage" }} />}
          >
            {t("settings.expenses.tab.rates")}
          </TabsTab>
        </TabsList>
      </Tabs>
      {tab === "options" ? (
        <ForeignTolerance />
      ) : tab === "mileage" ? (
        <MileageRates />
      ) : (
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
              {error ? t("settings.expenses.loadFailed") : null}
            </p>
          )}
        </section>
      )}
      {editing && tab === "categories" && (
        <CategorySheet category={editing.category} onClose={() => setEditing(null)} />
      )}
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
            className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
          >
            <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">
              {category.name}
            </span>
            {category.ledgerCode && (
              <span className="text-muted-foreground tabular-nums">
                {t("settings.expenses.ledgerCode", { code: category.ledgerCode })}
              </span>
            )}
            {!category.active && (
              <StatusPill tone="NEUTRAL">{t("settings.expenses.off")}</StatusPill>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}
