import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import { DocumentListDocument, MoveDocumentDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import {
  type DocumentCategoryChoice,
  type DocumentSubject,
  placeDocument,
  type DocumentRow,
} from "./cache";
import { CategorySelect } from "./CategorySelect";
import { documentUploadErrorText } from "./documentRefusal";
import { DocumentFieldDialog } from "./DocumentFieldDialog";

type Props = {
  employee: DocumentSubject;
  document: DocumentRow;
  categories: readonly DocumentCategoryChoice[];
  onClose: () => void;
};

/** Asks which category a document belongs in; a refused category shows under the field. */
export function MoveDocumentDialog({ employee, document, categories, onClose }: Props) {
  const [category, setCategory] = useState(document.category.key);
  const [move, { loading, payloadError, reset }] = usePayloadMutation(MoveDocumentDocument, {
    update: (cache, { data }) => {
      const changed = data?.documents.moveDocument.document;
      if (changed) placeDocument(cache, employee, changed);
    },
    // The People tab's list sorts, filters and pages on the server, so it reads again.
    refetch: [DocumentListDocument],
  });
  const fields = payloadError?.__typename === "InvalidInputError" ? payloadError.fields : [];
  const code = fields.find(({ field }) => field === "category")?.code;

  const close = () => {
    reset();
    onClose();
  };
  const submit = () =>
    void move({ variables: { input: { id: document.id, category } } }).then(
      () => onClose(),
      () => undefined,
    );

  return (
    <DocumentFieldDialog
      title={t("documents.move.title")}
      submitLabel={t("documents.move.submit")}
      loading={loading}
      failure={payloadError && !code ? payloadError.message : null}
      onClose={close}
      onSubmit={submit}
    >
      <div className="flex flex-col gap-2">
        <CategorySelect
          id="document-category"
          value={category}
          categories={categories}
          error={code ? documentUploadErrorText(code) : undefined}
          onChange={setCategory}
        />
      </div>
    </DocumentFieldDialog>
  );
}
