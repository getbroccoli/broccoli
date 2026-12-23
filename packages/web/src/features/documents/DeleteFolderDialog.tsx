import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { DeleteDocumentFolderDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { DOCUMENT_SECTIONS, type DocumentCategorySection, type DocumentFolderRow } from "./cache";
import { changeFailureText } from "./documentRefusal";
import { contentsInWords, documentsInFolder } from "./folderRows";

type Props = {
  section: DocumentCategorySection;
  folder: DocumentFolderRow;
  onClose: () => void;
};

/**
 * Confirms deleting an empty folder; a folder that holds anything says so and only closes, as the
 * server refuses it too.
 */
export function DeleteFolderDialog({ section, folder, onClose }: Props) {
  const [remove, { loading, error, payloadError, reset }] = usePayloadMutation(
    DeleteDocumentFolderDocument,
    { refetch: DOCUMENT_SECTIONS },
  );
  const folders = section.folders.filter(({ parentId }) => parentId === folder.id).length;
  const documents = documentsInFolder(section, folder.id);
  const holds = folders + documents > 0;
  // Something landed in it after the list was read: the server's refusal says so.
  const full = holds || payloadError?.__typename === "ConflictError";

  const failure = changeFailureText({ error, payloadError });

  const close = () => {
    reset();
    onClose();
  };
  const confirm = () =>
    void remove({ variables: { input: { id: folder.id } } }).then(
      () => {
        toast.success(t("documents.folders.deleted"));
        onClose();
      },
      () => undefined,
    );

  return (
    <AlertDialog
      open
      onOpenChange={(nextOpen) => {
        if (!loading && !nextOpen) close();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t(full ? "documents.folders.cannotDeleteTitle" : "documents.folders.deleteTitle", {
              name: folder.name,
            })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {!full && t("documents.folders.deleteBody")}
            {full &&
              (holds
                ? t("documents.folders.cannotDeleteBody", {
                    name: folder.name,
                    contents: contentsInWords(folders, documents),
                  })
                : payloadError?.message)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failure && !full && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        )}
        <AlertDialogFooter>
          {full ? (
            <AlertDialogCancel>{t("documents.folders.ok")}</AlertDialogCancel>
          ) : (
            <>
              <AlertDialogCancel disabled={loading}>{t("documents.add.cancel")}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" disabled={loading} onClick={confirm}>
                {t("documents.delete.confirm")}
              </AlertDialogAction>
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
