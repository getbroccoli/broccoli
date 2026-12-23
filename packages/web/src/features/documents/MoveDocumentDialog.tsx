import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { FieldError } from "@getbroccoli/web-sdk/ui";

import { DocumentListDocument, MoveDocumentDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { DOCUMENT_SECTIONS, type DocumentRow, type DocumentSubject, placeDocument } from "./cache";
import { changeFailureText, documentUploadErrorText } from "./documentRefusal";
import { DocumentFieldDialog } from "./DocumentFieldDialog";
import { placeKey, placeOptions } from "./folderTree";
import { PlacePicker } from "./PlacePicker";
import { useDocumentSections } from "./useDocumentSections";

type Props = {
  employee: DocumentSubject;
  document: DocumentRow;
  onClose: () => void;
};

/** Asks which category or folder a document goes to; a refused place shows under the tree. */
export function MoveDocumentDialog({ employee, document, onClose }: Props) {
  const current = { category: document.category.key, folderId: document.folderId ?? null };
  const [target, setTarget] = useState(current);
  const sections = useDocumentSections(employee);
  const [move, { loading, error, payloadError, reset }] = usePayloadMutation(MoveDocumentDocument, {
    update: (cache, { data }) => {
      const changed = data?.documents.moveDocument.document;
      if (changed) placeDocument(cache, employee, changed);
    },
    // The People tab's list pages on the server, and folders count their documents.
    refetch: [DocumentListDocument, ...DOCUMENT_SECTIONS],
  });
  const fields = payloadError?.__typename === "InvalidInputError" ? payloadError.fields : [];
  const code = fields.find(({ field }) => field === "category" || field === "folderId")?.code;

  const close = () => {
    reset();
    onClose();
  };
  const submit = () =>
    void move({ variables: { input: { id: document.id, ...target } } }).then(
      () => onClose(),
      () => undefined,
    );

  return (
    <DocumentFieldDialog
      title={t("documents.move.title", { name: document.name })}
      submitLabel={t("documents.move.submit")}
      loading={loading}
      unchanged={placeKey(target) === placeKey(current)}
      failure={code ? null : changeFailureText({ error, payloadError })}
      onClose={close}
      onSubmit={submit}
    >
      <div className="flex flex-col gap-2">
        <PlacePicker
          label={t("documents.add.folder")}
          options={placeOptions(sections ?? [])}
          value={placeKey(target)}
          current={placeKey(current)}
          onChange={({ category, folderId }) => setTarget({ category, folderId })}
        />
        {sections && sections.length > 1 && (
          <p className="text-[13px] text-muted-foreground">
            {t(document.visibility ? "documents.move.hint" : "documents.move.categoryHint")}
          </p>
        )}
        <FieldError
          id="document-move-error"
          message={code ? documentUploadErrorText(code) : undefined}
        />
      </div>
    </DocumentFieldDialog>
  );
}
