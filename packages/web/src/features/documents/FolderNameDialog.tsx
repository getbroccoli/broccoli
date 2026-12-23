import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";

import {
  CreateDocumentFolderDocument,
  RenameDocumentFolderDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { DOCUMENT_SECTIONS, type DocumentFolderRow, type DocumentSubject } from "./cache";
import { changeFailureText, documentUploadErrorText } from "./documentRefusal";
import { DocumentFieldDialog } from "./DocumentFieldDialog";

type Props = {
  onClose: () => void;
} & (
  | {
      /** Makes a folder in this place. */
      create: {
        employee: DocumentSubject;
        category: { key: string };
        parent: DocumentFolderRow | undefined;
      };
      /** What the page calls that place; none at the top level of a company without categories. */
      place: string | undefined;
    }
  | { rename: DocumentFolderRow }
);

/** Asks a new folder's name, or a folder's new name; a refused name shows under the field. */
export function FolderNameDialog(props: Props) {
  const renaming = "rename" in props ? props.rename : undefined;
  const [name, setName] = useState(renaming?.name ?? "");
  const options = { refetch: DOCUMENT_SECTIONS };
  const [create, created] = usePayloadMutation(CreateDocumentFolderDocument, options);
  const [rename, renamed] = usePayloadMutation(RenameDocumentFolderDocument, options);
  const { loading, error, payloadError, reset } = renaming ? renamed : created;
  const fields = payloadError?.__typename === "InvalidInputError" ? payloadError.fields : [];
  const code = fields.find(({ field }) => field === "name")?.code;

  const close = () => {
    reset();
    props.onClose();
  };
  const submit = () =>
    void (
      "rename" in props
        ? rename({ variables: { input: { id: props.rename.id, name } } })
        : create({
            variables: {
              input: {
                employeeId: props.create.employee?.id ?? null,
                category: props.create.category.key,
                parentId: props.create.parent?.id ?? null,
                name,
              },
            },
          })
    ).then(props.onClose, () => undefined);

  return (
    <DocumentFieldDialog
      title={t(renaming ? "documents.folders.renameTitle" : "documents.folders.newTitle")}
      submitLabel={t(renaming ? "documents.rename.submit" : "documents.folders.create")}
      loading={loading}
      failure={code ? null : changeFailureText({ error, payloadError })}
      onClose={close}
      onSubmit={submit}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="document-folder-name">{t("documents.folders.name")}</Label>
        <Input
          id="document-folder-name"
          value={name}
          maxLength={100}
          autoFocus
          aria-invalid={Boolean(code)}
          aria-describedby="document-folder-name-hint document-folder-name-error"
          onChange={(event) => setName(event.target.value)}
        />
        {"create" in props && props.place && (
          <p id="document-folder-name-hint" className="text-[13px] text-muted-foreground">
            {t("documents.folders.newHint", { place: props.place })}
          </p>
        )}
        <FieldError
          id="document-folder-name-error"
          message={code ? documentUploadErrorText(code) : undefined}
        />
      </div>
    </DocumentFieldDialog>
  );
}
