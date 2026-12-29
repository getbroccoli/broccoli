import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";

import { DocumentListDocument, RenameDocumentDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type DocumentSubject, placeDocument, type DocumentRow } from "./cache";
import { changeFailureText, documentUploadErrorText } from "./documentRefusal";
import { DocumentFieldDialog } from "./DocumentFieldDialog";

type Props = {
  employee: DocumentSubject;
  document: DocumentRow;
  onClose: () => void;
};

/** Asks for a document's new name; a refused name shows under the field. Mounted as it opens. */
export function RenameDocumentDialog({ employee, document, onClose }: Props) {
  const [name, setName] = useState(document.name);
  const [rename, { loading, error, payloadError, reset }] = usePayloadMutation(
    RenameDocumentDocument,
    {
      update: (cache, { data }) => {
        const changed = data?.documents.renameDocument.document;
        if (changed) placeDocument(cache, employee, changed);
      },
      // The People tab's list sorts, filters and pages on the server, so it reads again.
      refetch: [DocumentListDocument],
    },
  );
  const fields = payloadError?.__typename === "InvalidInputError" ? payloadError.fields : [];
  const code = fields.find(({ field }) => field === "name")?.code;

  const close = () => {
    reset();
    onClose();
  };
  const submit = () =>
    void rename({ variables: { input: { id: document.id, name } } }).then(
      () => onClose(),
      () => undefined,
    );

  return (
    <DocumentFieldDialog
      title={t("documents.rename.title")}
      submitLabel={t("documents.rename.submit")}
      loading={loading}
      failure={code ? null : changeFailureText({ error, payloadError })}
      onClose={close}
      onSubmit={submit}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="document-name">{t("documents.add.name")}</Label>
        <Input
          id="document-name"
          value={name}
          maxLength={255}
          aria-invalid={Boolean(code)}
          aria-describedby="document-name-error"
          onChange={(event) => setName(event.target.value)}
        />
        <FieldError
          id="document-name-error"
          message={code ? documentUploadErrorText(code) : undefined}
        />
      </div>
    </DocumentFieldDialog>
  );
}
