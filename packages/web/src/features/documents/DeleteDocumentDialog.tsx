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

import {
  DeleteDocumentDocument,
  DocumentListDocument,
  DocumentPeopleDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetDocument } from "./cache";
import { refusalText } from "./documentRefusal";
import { leftOutText, type OwnedDocument } from "./documentsBulk";
import { documentsText } from "./folderRows";
import { useEachDocument } from "./useEachDocument";

type Props = {
  documents: readonly OwnedDocument[];
  /** Runs for each document deleted, while the others may still wait. */
  onDeleted?: (id: string) => void;
  onClose: () => void;
};

/** Confirms deleting documents and their files for good; their history keeps the line. */
export function DeleteDocumentDialog({ documents, onDeleted, onClose }: Props) {
  const [remove] = usePayloadMutation(DeleteDocumentDocument, {
    update: (cache, { data }) => {
      const deletedId = data?.documents.deleteDocument.deletedDocumentId;
      const deleted = documents.find(({ document }) => document.id === deletedId);
      if (deleted) forgetDocument(cache, deleted.employee, deleted.document.id);
    },
  });
  const { run, running, left, error } = useEachDocument({
    documents: documents.map(({ document }) => document),
    change: ({ id }) => remove({ variables: { input: { id } } }),
    onChanged: onDeleted,
    // The People tab's lists sort, filter, count and page on the server, so they read again.
    refetch: [DocumentListDocument, DocumentPeopleDocument],
  });
  const total = documents.length;
  const failure = leftOutText(
    "documents.delete.leftOut",
    { left: left.length, total },
    refusalText(error),
  );
  const confirm = async () => {
    if (!(await run())) return;
    toast.success(
      total === 1
        ? t("documents.delete.deleted")
        : t("documents.delete.deletedSeveral", { count: String(total) }),
    );
    onClose();
  };

  return (
    <AlertDialog
      open
      onOpenChange={(nextOpen) => {
        if (!running && !nextOpen) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("documents.delete.title", {
              name: left.length === 1 ? left[0]!.name : documentsText(left.length),
            })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {deleteBody(documents.filter(({ document }) => left.includes(document)))}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={running}>{t("documents.add.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={running}
            onClick={() => void confirm()}
          >
            {t("documents.delete.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Who loses the documents, naming the employee when there is one document. */
function deleteBody(documents: readonly OwnedDocument[]): string {
  if (documents.length > 1) return t("documents.delete.bodySeveral");
  const employee = documents[0]?.employee;
  return employee
    ? t("documents.delete.body", { employee: employee.firstName })
    : t("documents.delete.companyBody");
}
