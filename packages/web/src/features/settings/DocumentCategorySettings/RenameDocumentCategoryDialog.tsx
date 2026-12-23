import { type FormEvent, useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";

import { RenameDocumentCategoryDocument } from "@/__generated__/graphql";
import { categoryNameMessage } from "@/features/documents";
import { t } from "@/i18n";

import type { DocumentCategorySetting } from "./cache";
import { useCategorySaved } from "./useCategorySaved";

type Props = {
  category: DocumentCategorySetting;
  onClose: () => void;
};

/** Asks for a category's new name; its key never changes. */
export function RenameDocumentCategoryDialog({ category, onClose }: Props) {
  const [name, setName] = useState(category.name);
  const onSaved = useCategorySaved(onClose);
  const [renameCategory, renaming] = usePayloadMutation(RenameDocumentCategoryDocument);
  const refusal = renaming.payloadError;
  const fieldCode =
    refusal?.__typename === "InvalidInputError"
      ? refusal.fields.find(({ field }) => field === "name")?.code
      : undefined;
  const error = refusal
    ? fieldCode
      ? categoryNameMessage(fieldCode)
      : refusal.message
    : renaming.error
      ? t("settings.documents.saveFailed")
      : null;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const saved = await renameCategory({
      variables: { input: { key: category.key, name } },
    }).catch(() => null);
    if (saved?.documentCategorySetting) onSaved(saved.documentCategorySetting);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !renaming.loading && onClose()}>
      <DialogContent closeLabel={t("settings.documents.close")}>
        <form onSubmit={(event) => void save(event)} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t("settings.documents.renameTitle")}</DialogTitle>
          </DialogHeader>
          <NameField value={name} onChange={setName} error={error} />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" />}>
              {t("settings.documents.cancel")}
            </DialogClose>
            <Button type="submit" disabled={renaming.loading}>
              {t("settings.documents.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type NameFieldProps = {
  value: string;
  onChange: (value: string) => void;
  /** Why the last save was refused; none shows the hint. */
  error: string | null;
};

/** The category's name, with its hint or the reason a save was refused. */
function NameField({ value, onChange, error }: NameFieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="document-category-name">{t("settings.documents.name")}</Label>
      <Input
        id="document-category-name"
        value={value}
        autoFocus
        aria-invalid={error !== null}
        aria-describedby="document-category-name-note"
        onChange={(event) => onChange(event.target.value)}
      />
      <p
        id="document-category-name-note"
        role={error ? "alert" : undefined}
        className={error ? "text-[13px] text-destructive" : "text-[13px] text-muted-foreground"}
      >
        {error ?? t("settings.documents.nameHint")}
      </p>
    </div>
  );
}
