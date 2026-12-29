import { DotsThree } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { SetDocumentCategorySensitiveDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { affectedProfiles } from "./affectedProfiles";
import { type DocumentCategorySetting, rememberCategory } from "./cache";
import { ChangeSensitivityDialog } from "./ChangeSensitivityDialog";
import { CategoryVisibilityDialog } from "./CategoryVisibilityDialog";
import { DeleteDocumentCategoryDialog } from "./DeleteDocumentCategoryDialog";
import { RenameDocumentCategoryDialog } from "./RenameDocumentCategoryDialog";

type Props = {
  category: DocumentCategorySetting;
  /** Reloads the page, after a refusal showed the category changed under this menu. */
  onStale: () => void;
};

/** A category's ⋯ menu: rename, change who can see it, turn it sensitive or ordinary, and delete it while empty. */
export function DocumentCategoryMenu({ category, onStale }: Props) {
  const [open, setOpen] = useState<
    "rename" | "visibility" | "sensitive" | "ordinary" | "delete" | null
  >(null);
  const cache = useCache();
  const [setSensitive, changing] = usePayloadMutation(SetDocumentCategorySensitiveDocument);

  const changeSensitivity = async (sensitive: boolean) => {
    const changed = await setSensitive({
      variables: { input: { key: category.key, sensitive } },
    }).catch(() => null);
    const setting = changed?.documentCategorySetting;
    if (!setting) {
      toast(t("settings.documents.sensitivityFailed"));
      onStale();
      return;
    }
    rememberCategory(cache, setting);
    toast(
      t(sensitive ? "settings.documents.nowSensitive" : "settings.documents.nowOrdinary", {
        name: setting.name,
      }),
    );
  };
  // Asks first only when someone would gain or lose the category.
  const turn = (sensitive: boolean) => {
    if (affectedProfiles(category, sensitive).length === 0) void changeSensitivity(sensitive);
    else setOpen(sensitive ? "sensitive" : "ordinary");
  };
  const close = () => setOpen(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("settings.documents.more", { name: category.name })}
            />
          }
        >
          <DotsThree weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto max-w-80">
          <DropdownMenuItem onClick={() => setOpen("rename")}>
            {t("settings.documents.rename")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setOpen("visibility")}>
            {t(
              category.kind === "EMPLOYEE_DOCUMENTS"
                ? "settings.documents.changeNewFiles"
                : "settings.documents.changeVisibility",
            )}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={changing.loading} onClick={() => turn(!category.sensitive)}>
            {t(
              category.sensitive
                ? "settings.documents.makeOrdinary"
                : "settings.documents.makeSensitive",
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={category.documentCount > 0}
            onClick={() => setOpen("delete")}
            className="flex-col items-start gap-0.5"
          >
            <span>{t("settings.documents.delete")}</span>
            {category.documentCount > 0 && (
              <small className="text-xs text-muted-foreground">
                {t("settings.documents.deleteBlocked")}
              </small>
            )}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Mounted per opening, so each starts from the category as it is now. */}
      {open === "rename" && <RenameDocumentCategoryDialog category={category} onClose={close} />}
      {open === "visibility" && <CategoryVisibilityDialog category={category} onClose={close} />}
      {(open === "sensitive" || open === "ordinary") && (
        <ChangeSensitivityDialog
          category={category}
          sensitive={open === "sensitive"}
          onClose={close}
          onStale={onStale}
        />
      )}
      {open === "delete" && (
        <DeleteDocumentCategoryDialog category={category} onClose={close} onStale={onStale} />
      )}
    </>
  );
}
