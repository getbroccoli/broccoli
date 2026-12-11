import { type FormEvent, useState } from "react";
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
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";

import {
  CreateDocumentCategoryDocument,
  type DocumentCategoryKind,
  RenameDocumentCategoryDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type DocumentCategorySetting, rememberCategory } from "./cache";

type Props = {
  /** The category to rename; null adds one to `kind`. */
  category: DocumentCategorySetting | null;
  kind: DocumentCategoryKind;
  onClose: () => void;
};

/** Asks for a category's name, for a new category or to rename one; its key never changes. */
export function DocumentCategoryNameDialog({ category, kind, onClose }: Props) {
  const [name, setName] = useState(category?.name ?? "");
  const cache = useCache();
  const [createCategory, creation] = usePayloadMutation(CreateDocumentCategoryDocument);
  const [renameCategory, renaming] = usePayloadMutation(RenameDocumentCategoryDocument);
  const saving = category ? renaming : creation;
  const refusal = saving.payloadError;
  const fieldCode =
    refusal?.__typename === "InvalidInputError"
      ? refusal.fields.find(({ field }) => field === "name")?.code
      : undefined;
  const error = refusal
    ? (nameMessage(fieldCode) ?? refusal.message)
    : saving.error
      ? t("settings.documents.saveFailed")
      : null;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const saved = await (
      category
        ? renameCategory({ variables: { input: { key: category.key, name } } })
        : createCategory({ variables: { input: { name, kind } } })
    ).catch(() => null);
    const setting = saved?.documentCategorySetting;
    if (!setting) return;
    rememberCategory(cache, setting);
    toast(
      t(category ? "settings.documents.saved" : "settings.documents.added", {
        name: setting.name,
      }),
    );
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving.loading && onClose()}>
      <DialogContent size="m" closeLabel={t("settings.documents.close")}>
        <form onSubmit={(event) => void save(event)} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>
              {t(category ? "settings.documents.renameTitle" : "settings.documents.createTitle")}
            </DialogTitle>
          </DialogHeader>
          <NameField value={name} onChange={setName} error={error} />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("settings.documents.cancel")}
            </DialogClose>
            <Button type="submit" disabled={saving.loading}>
              {t(category ? "settings.documents.save" : "settings.documents.create")}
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

/** The name field's message for a refused save, by its error code; an unknown code reads generic. */
function nameMessage(code: string | undefined): string | null {
  if (code === "required") return t("settings.documents.nameRequired");
  if (code === "too_long") return t("settings.documents.nameTooLong");
  if (code === "invalid") return t("settings.documents.nameInvalid");
  if (code === "taken") return t("settings.documents.nameTaken");
  return code === undefined ? null : t("settings.documents.saveFailed");
}
