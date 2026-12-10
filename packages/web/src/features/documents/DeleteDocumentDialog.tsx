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

import { DeleteDocumentDocument, DocumentListDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type DocumentRow, forgetDocument } from "./cache";

type Props = {
  employeeId: string;
  /** The employee whose document it is, named in the confirmation. */
  employeeName: string;
  document: DocumentRow;
  onClose: () => void;
};

/** Confirms deleting a document and its file for good; the employee's history keeps the line. */
export function DeleteDocumentDialog({ employeeId, employeeName, document, onClose }: Props) {
  const [remove, { loading, payloadError, reset }] = usePayloadMutation(DeleteDocumentDocument, {
    update: (cache, { data }) => {
      const deletedId = data?.documents.deleteDocument.deletedDocumentId;
      if (deletedId) forgetDocument(cache, employeeId, deletedId);
    },
    // The People tab's list sorts, filters and pages on the server, so it reads again.
    refetch: [DocumentListDocument],
  });

  const close = () => {
    reset();
    onClose();
  };
  const confirm = async () => {
    await remove({ variables: { input: { id: document.id } } }).then(
      () => {
        toast.success(t("documents.delete.deleted"));
        onClose();
      },
      () => undefined,
    );
  };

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
            {t("documents.delete.title", { name: document.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("documents.delete.body", { employee: employeeName })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {payloadError && (
          <p role="alert" className="text-sm text-destructive">
            {payloadError.message}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>{t("documents.add.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={loading}
            onClick={() => void confirm()}
          >
            {t("documents.delete.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
