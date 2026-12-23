import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import { CreateDocumentCategoryDocument, type DocumentCategoryKind } from "@/__generated__/graphql";
import { type CategoryDraft, categoryNameMessage, NewCategoryDialog } from "@/features/documents";
import { t } from "@/i18n";

import { rememberCategory } from "./cache";

type Props = { kind: DocumentCategoryKind; onClose: () => void };

/** Asks for a new category and saves it; a refused name shows under the field. */
export function NewDocumentCategory({ kind, onClose }: Props) {
  const cache = useCache();
  const [createCategory, creation] = usePayloadMutation(CreateDocumentCategoryDocument);
  const refusal = creation.payloadError;
  const code =
    refusal?.__typename === "InvalidInputError"
      ? refusal.fields.find(({ field }) => field === "name")?.code
      : undefined;

  const add = async (draft: CategoryDraft) => {
    const saved = await createCategory({ variables: { input: draft } }).catch(() => null);
    const setting = saved?.documentCategorySetting;
    if (!setting) return;
    rememberCategory(cache, setting);
    toast(t("settings.documents.added", { name: setting.name }));
    onClose();
  };

  return (
    <NewCategoryDialog
      kind={kind}
      saving={creation.loading}
      error={
        code
          ? categoryNameMessage(code)
          : (refusal?.message ?? (creation.error ? t("settings.documents.saveFailed") : null))
      }
      onAdd={(draft) => void add(draft)}
      onClose={onClose}
    />
  );
}
