import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { FieldError } from "@getbroccoli/web-sdk/ui";

import { MoveDocumentFolderDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { DOCUMENT_SECTIONS, type DocumentCategorySection, type DocumentFolderRow } from "./cache";
import { changeFailureText, documentUploadErrorText } from "./documentRefusal";
import { DocumentFieldDialog } from "./DocumentFieldDialog";
import { folderBranch, placeKey, placeOptions } from "./folderTree";
import { PlacePicker } from "./PlacePicker";

type Props = {
  /** Every category listed, which decides whether to say that a folder keeps to its own. */
  sections: readonly DocumentCategorySection[];
  section: DocumentCategorySection;
  folder: DocumentFolderRow;
  onClose: () => void;
};

/** Asks where in its category a folder goes; never into itself or a folder below it. */
export function MoveFolderDialog({ sections, section, folder, onClose }: Props) {
  const category = section.category.key;
  const current = placeKey({ category, folderId: folder.parentId });
  const [parentId, setParentId] = useState(folder.parentId);
  const [move, { loading, error, payloadError, reset }] = usePayloadMutation(
    MoveDocumentFolderDocument,
    {
      refetch: DOCUMENT_SECTIONS,
    },
  );
  const fields = payloadError?.__typename === "InvalidInputError" ? payloadError.fields : [];
  const code = fields.find(({ field }) => field === "parentId" || field === "name")?.code;
  const branch = [...folderBranch(section.folders, folder.id)];

  const close = () => {
    reset();
    onClose();
  };
  const submit = () =>
    void move({ variables: { input: { id: folder.id, parentId } } }).then(
      () => onClose(),
      () => undefined,
    );

  return (
    <DocumentFieldDialog
      title={t("documents.move.title", { name: folder.name })}
      submitLabel={t("documents.move.submit")}
      loading={loading}
      unchanged={parentId === folder.parentId}
      failure={code ? null : changeFailureText({ error, payloadError })}
      onClose={close}
      onSubmit={submit}
    >
      <div className="flex flex-col gap-2">
        <PlacePicker
          label={t("documents.add.folder")}
          options={placeOptions([section])}
          value={placeKey({ category, folderId: parentId })}
          current={current}
          disabled={new Set(branch.map((folderId) => placeKey({ category, folderId })))}
          onChange={({ folderId }) => setParentId(folderId)}
        />
        {sections.length > 1 && (
          <p className="text-[13px] text-muted-foreground">{t("documents.move.folderHint")}</p>
        )}
        <FieldError
          id="document-folder-move-error"
          message={code ? documentUploadErrorText(code) : undefined}
        />
      </div>
    </DocumentFieldDialog>
  );
}
