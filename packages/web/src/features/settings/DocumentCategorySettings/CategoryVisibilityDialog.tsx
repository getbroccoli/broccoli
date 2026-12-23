import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { SetDocumentCategoryVisibilityDocument } from "@/__generated__/graphql";
import { VisibilityChoice } from "@/features/documents";
import { t } from "@/i18n";

import type { DocumentCategorySetting } from "./cache";
import { useCategorySaved } from "./useCategorySaved";

type Props = { category: DocumentCategorySetting; onClose: () => void };

/** Changes who can see a category: its new files for employees' documents, all of them for the company's. */
export function CategoryVisibilityDialog({ category, onClose }: Props) {
  const [visibility, setVisibility] = useState(category.visibility);
  const onSaved = useCategorySaved(onClose);
  const [change, { loading, error, payloadError }] = usePayloadMutation(
    SetDocumentCategoryVisibilityDocument,
  );

  const failure = payloadError?.message ?? (error ? t("settings.documents.saveFailed") : null);
  const forNewFiles = category.kind === "EMPLOYEE_DOCUMENTS";

  const save = async () => {
    if (!visibility) return;
    const saved = await change({
      variables: { input: { key: category.key, visibility } },
    }).catch(() => null);
    if (saved?.documentCategorySetting) onSaved(saved.documentCategorySetting);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !loading && onClose()}>
      <DialogContent closeLabel={t("settings.documents.close")}>
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {t(
                forNewFiles
                  ? "settings.documents.newFilesTitle"
                  : "settings.documents.visibilityTitle",
                { name: category.name },
              )}
            </DialogTitle>
          </DialogHeader>
          {category.visibility === null && (
            <p className="text-sm text-muted-foreground">
              {t("settings.documents.visibilityByProfiles")}
            </p>
          )}
          <VisibilityChoice kind={category.kind} value={visibility} onChange={setVisibility} />
          {forNewFiles && (
            <p className="text-[13px] text-muted-foreground">
              {t("settings.documents.newFilesOnly")}
            </p>
          )}
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" disabled={loading} />}>
              {t("settings.documents.cancel")}
            </DialogClose>
            <Button type="submit" disabled={loading || visibility === category.visibility}>
              {t("settings.documents.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
