import { CaretDown, CaretUp } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button } from "@getbroccoli/web-sdk/ui";

import {
  type DocumentApproval,
  type DocumentCategoryKind,
  ReorderDocumentCategoriesDocument,
} from "@/__generated__/graphql";
import { SensitiveTag, visibilityText } from "@/features/documents";
import { type MessageKey, t } from "@/i18n";

import { type DocumentCategorySetting, rememberReorderedCategories } from "./cache";
import { DocumentCategoryMenu } from "./DocumentCategoryMenu";
import { NewDocumentCategory } from "./NewDocumentCategory";
import { reachLine } from "./reachLine";

type Props = {
  kind: DocumentCategoryKind;
  title: string;
  categories: readonly DocumentCategorySetting[];
  /** Reloads the page, after a refused order made what it shows stale. */
  onStale: () => void;
};

/** One kind's categories in a table: who reaches each, its documents, and the buttons that reorder it. */
export function DocumentCategoryList({ kind, title, categories, onStale }: Props) {
  const [creating, setCreating] = useState(false);
  const cache = useCache();
  const [only] = categories;
  const general = categories.length === 1 && only?.general ? only : null;
  const [reorderCategories, reordering] = usePayloadMutation(ReorderDocumentCategoriesDocument);

  const move = async (index: number, by: number) => {
    const keys = categories.map(({ key }) => key);
    const [moved] = keys.splice(index, 1);
    if (moved === undefined) return;
    keys.splice(index + by, 0, moved);
    try {
      const reordered = await reorderCategories({ variables: { input: { kind, keys } } });
      if (reordered.documentCategorySettings) {
        rememberReorderedCategories(cache, kind, reordered.documentCategorySettings);
      }
    } catch {
      // The server's order wins, so the page reloads to show it.
      toast(t("settings.documents.orderFailed"));
      onStale();
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{title}</h3>
        <Button type="button" variant="outline" onClick={() => setCreating(true)}>
          {t("settings.documents.new")}
        </Button>
      </div>
      {categories.length === 0 ? (
        <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
          {t("settings.documents.empty")}
        </p>
      ) : general ? (
        <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
          {t("settings.documents.withoutCategories", {
            visibility: visibilityText(general.visibility),
          })}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[56rem] table-fixed text-sm">
            <thead className="bg-muted/60 text-left">
              <tr className="border-b border-border">
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("settings.documents.column.category")}
                </th>
                <th scope="col" className="w-40 px-4 py-3 font-medium">
                  {t("settings.documents.column.approval")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("settings.documents.column.reach")}
                </th>
                <th scope="col" className="w-28 px-4 py-3 text-right font-medium">
                  {t("settings.documents.column.documents")}
                </th>
                <th scope="col" className="w-32 px-4 py-3">
                  <span className="sr-only">{t("settings.documents.column.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category, index) => (
                <tr key={category.key} className="border-b border-border last:border-0">
                  <th scope="row" className="px-4 py-3 text-left font-normal">
                    <span className="flex items-center gap-2 font-semibold">
                      <span className="[overflow-wrap:anywhere]">{category.name}</span>
                      {category.sensitive && <SensitiveTag />}
                    </span>
                  </th>
                  <td className="px-4 py-3 text-muted-foreground">
                    {approvalWord(category.approval)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {category.visibility
                      ? visibilityText(category.visibility)
                      : reachLine(category.reachedBy)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{category.documentCount}</td>
                  <td className="px-4 py-3">
                    <span className="flex items-center justify-end gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={t("settings.documents.moveUp", { name: category.name })}
                        disabled={reordering.loading || index === 0}
                        onClick={() => void move(index, -1)}
                      >
                        <CaretUp />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={t("settings.documents.moveDown", { name: category.name })}
                        disabled={reordering.loading || index === categories.length - 1}
                        onClick={() => void move(index, 1)}
                      >
                        <CaretDown />
                      </Button>
                      <DocumentCategoryMenu category={category} onStale={onStale} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating && <NewDocumentCategory kind={kind} onClose={() => setCreating(false)} />}
    </div>
  );
}

/** What each approval reads as; setting one is not part of this page. */
const APPROVALS: Record<DocumentApproval, MessageKey> = {
  MANAGER_APPROVAL: "settings.documents.approval.manager",
  OWNER_APPROVAL: "settings.documents.approval.owner",
  NO_APPROVAL: "settings.documents.approval.none",
};

function approvalWord(approval: DocumentApproval): string {
  return t(APPROVALS[approval]);
}
