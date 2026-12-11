import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { DeleteDocumentCategoryDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type DocumentCategorySetting, forgetCategory } from "./cache";

type Props = {
  category: DocumentCategorySetting;
  onClose: () => void;
  /** Reloads the page, after a refusal showed the category took documents meanwhile. */
  onStale: () => void;
};

/** Asks before deleting an empty category; with documents left in it, the server refuses. */
export function DeleteDocumentCategoryDialog({ category, onClose, onStale }: Props) {
  const cache = useCache();
  const [deleteCategory, deletion] = usePayloadMutation(DeleteDocumentCategoryDocument);
  const refusal = deletion.payloadError;
  const error = refusal?.message ?? (deletion.error ? t("settings.documents.saveFailed") : null);

  const remove = async () => {
    const deleted = await deleteCategory({
      variables: { input: { key: category.key } },
    }).catch(() => null);
    if (!deleted?.deletedDocumentCategoryKey) {
      onStale();
      return;
    }
    forgetCategory(cache, category.key);
    toast(t("settings.documents.deleted", { name: category.name }));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !deletion.loading && onClose()}>
      <DialogContent closeLabel={t("settings.documents.close")}>
        <div className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {t("settings.documents.deleteTitle", { name: category.name })}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("settings.documents.deleteBody")}</p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("settings.documents.cancel")}
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              disabled={deletion.loading}
              onClick={() => void remove()}
            >
              {t("settings.documents.delete")}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
