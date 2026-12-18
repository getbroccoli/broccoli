import { useQuery } from "@getbroccoli/web-sdk/data";
import { Button, Skeleton, StatusPill } from "@getbroccoli/web-sdk/ui";
import { Plus } from "@phosphor-icons/react";
import { useState } from "react";

import {
  ExpenseCategoriesDocument,
  type ExpenseCategoryPartsFragment,
} from "../__generated__/graphql";
import { t } from "../i18n";

import { CategorySheet } from "./CategorySheet";

/** Null: a new category. */
type Editing = { category: ExpenseCategoryPartsFragment | null } | null;

/** The Expenses settings: the categories employees pick for their expense lines. */
export function ExpensesSettingsPage() {
  const { data, loading, error } = useQuery(ExpenseCategoriesDocument, {});
  const [editing, setEditing] = useState<Editing>(null);
  const categories = data?.expenseCategories;

  return (
    <>
      <header className="flex flex-col gap-1 pb-6">
        <title>{`${t("settings.expenses.title")} · ${t("app.name")}`}</title>
        <h1 tabIndex={-1} className="text-[26px] leading-tight font-semibold outline-none">
          {t("settings.expenses.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("settings.expenses.subtitle")}</p>
      </header>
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
      {editing && <CategorySheet category={editing.category} onClose={() => setEditing(null)} />}
    </>
  );
}

type ListProps = {
  categories: readonly ExpenseCategoryPartsFragment[];
  onOpen: (category: ExpenseCategoryPartsFragment) => void;
};

function CategoryList({ categories, onOpen }: ListProps) {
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
