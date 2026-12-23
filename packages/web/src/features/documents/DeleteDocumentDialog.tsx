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

import { type DocumentSubject, forgetDocument, type DocumentRow } from "./cache";
import { changeFailureText } from "./documentRefusal";

type Props = {
  employee: DocumentSubject;
  document: DocumentRow;
  onClose: () => void;
};

/** Confirms deleting a document and its file for good; its history keeps the line. */
export function DeleteDocumentDialog({ employee, document, onClose }: Props) {
  const [remove, { loading, error, payloadError, reset }] = usePayloadMutation(
    DeleteDocumentDocument,
    {
      update: (cache, { data }) => {
        const deletedId = data?.documents.deleteDocument.deletedDocumentId;
        if (deletedId) forgetDocument(cache, employee, deletedId);
      },
      // The People tab's lists sort, filter, count and page on the server, so they read again.
      refetch: [DocumentListDocument, DocumentPeopleDocument],
    },
  );

  const failure = changeFailureText({ error, payloadError });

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
            {employee
              ? t("documents.delete.body", { employee: employee.firstName })
              : t("documents.delete.companyBody")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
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
