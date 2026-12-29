import { useQuery } from "@getbroccoli/web-sdk/data";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";
import { Plus } from "@phosphor-icons/react";
import { useState } from "react";

import { InventoryCategoriesDocument } from "../__generated__/graphql";
import { t } from "../i18n";

import { CategoryDrawer } from "./CategoryDrawer";
import { assetFieldsOf, type CategoryRow, categoryRows } from "./categoryFields";
import { CategoryList } from "./CategoryList";

/** Settings › Inventory: the categories, renamed, reordered and made inactive here. */
export function InventorySettingsPage() {
  const { data, loading, error } = useQuery(InventoryCategoriesDocument);
  const [editing, setEditing] = useState<CategoryRow | null | undefined>(undefined);
  const rows = data
    ? categoryRows(
        data.records.edges.map(({ node }) => node),
        assetFieldsOf(data.recordTypes),
      )
    : null;

  return (
    <>
      <p className="pb-6 text-sm text-muted-foreground">{t("settings.inventory.subtitle")}</p>
      <section aria-labelledby="inventory-categories" className="flex max-w-3xl flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="inventory-categories" className="text-[15px] font-semibold">
            {t("settings.inventory.categories")}
          </h2>
          <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
            <Plus aria-hidden />
            {t("settings.inventory.add")}
          </Button>
        </div>
        {rows ? (
          <CategoryList rows={rows} onOpen={setEditing} />
        ) : loading ? (
          <Skeleton className="h-64 rounded-xl" />
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {error ? t("settings.inventory.loadFailed") : null}
          </p>
        )}
      </section>
      {editing !== undefined && (
        <CategoryDrawer category={editing} onClose={() => setEditing(undefined)} />
      )}
    </>
  );
}
