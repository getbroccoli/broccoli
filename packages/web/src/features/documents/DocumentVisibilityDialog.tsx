import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import { DocumentListDocument, SetDocumentVisibilityDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type DocumentRow, type DocumentSubject, placeDocument } from "./cache";
import { changeFailureText } from "./documentRefusal";
import { DocumentFieldDialog } from "./DocumentFieldDialog";
import { VisibilityChoice } from "./VisibilityChoice";

type Props = {
  employee: NonNullable<DocumentSubject>;
  document: DocumentRow;
  onClose: () => void;
};

/** Changes who can see one employee's file. Mounted as it opens. */
export function DocumentVisibilityDialog({ employee, document, onClose }: Props) {
  const [visibility, setVisibility] = useState(document.visibility);
  const [change, { loading, error, payloadError, reset }] = usePayloadMutation(
    SetDocumentVisibilityDocument,
    {
      update: (cache, { data }) => {
        const changed = data?.documents.setDocumentVisibility.document;
        if (changed) placeDocument(cache, employee, changed);
      },
      refetch: [DocumentListDocument],
    },
  );

  const close = () => {
    reset();
    onClose();
  };
  const submit = () => {
    if (!visibility) return;
    void change({ variables: { input: { id: document.id, visibility } } }).then(
      onClose,
      () => undefined,
    );
  };

  return (
    <DocumentFieldDialog
      title={t("documents.visibility.fileTitle", { name: document.name })}
      submitLabel={t("documents.visibility.save")}
      loading={loading}
      unchanged={visibility === document.visibility}
      failure={changeFailureText({ error, payloadError })}
      onClose={close}
      onSubmit={submit}
    >
      <VisibilityChoice value={visibility} employee={employee} onChange={setVisibility} />
    </DocumentFieldDialog>
  );
}
