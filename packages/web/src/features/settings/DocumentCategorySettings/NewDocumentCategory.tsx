import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
  CreateDocumentCategoryDocument,
  type DocumentCategoryKind,
  ProfilesLosingNewSensitiveCategoryDocument,
} from "@/__generated__/graphql";
import { useRefetchQueries } from "@/apollo";
import { type CategoryDraft, categoryNameMessage, CategoryDraftDialog } from "@/features/documents";
import { t } from "@/i18n";

import { rememberCategory } from "./cache";

type Props = { kind: DocumentCategoryKind; onClose: () => void };

/** Asks for a new category and saves it; a refused name shows under its field. */
export function NewDocumentCategory({ kind, onClose }: Props) {
  const cache = useCache();
  const refetchQueries = useRefetchQueries();
  const [createCategory, creation] = usePayloadMutation(CreateDocumentCategoryDocument);
  const refusal = creation.payloadError;
  const code =
    refusal?.__typename === "InvalidInputError"
      ? refusal.fields.find(({ field }) => field === "name")?.code
      : undefined;

  const add = async (draft: CategoryDraft) => {
    const saved = await createCategory({ variables: { input: draft } }).catch(() => null);
    const setting = saved?.documentCategorySetting;
    if (!setting) {
      // The refusal may name a profile added since the dialog listed who won't see the category.
      void refetchQueries({ include: [ProfilesLosingNewSensitiveCategoryDocument] });
      return;
    }
    rememberCategory(cache, setting);
    toast(t("settings.documents.added", { name: setting.name }));
    onClose();
  };

  return (
    <CategoryDraftDialog
      kind={kind}
      saving={creation.loading}
      nameError={code ? categoryNameMessage(code) : null}
      failure={
        code
          ? null
          : (refusal?.message ?? (creation.error ? t("documents.error.changeFailed") : null))
      }
      onSave={(draft) => void add(draft)}
      onClose={onClose}
    />
  );
}
