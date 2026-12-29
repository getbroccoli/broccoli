import { useRef } from "react";
import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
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
import { isAlreadyGone, refusalText } from "./documentRefusal";
import { deleteBody, leftUndeletedText, type OwnedDocument } from "./documentsBulk";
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
  const cache = useCache();
  const [remove] = usePayloadMutation(DeleteDocumentDocument);
  // The server doesn't say whether a missing document was deleted or only hidden from the viewer.
  const someMissing = useRef(false);
  const { run, running, left, error } = useEachDocument({
    documents: documents.map(({ document }) => document),
    change: async ({ id }) => {
      await remove({ variables: { input: { id } } }).catch((error: unknown) => {
        if (!isAlreadyGone(error)) throw error;
        someMissing.current = true;
      });
      const deleted = documents.find(({ document }) => document.id === id);
      if (deleted) forgetDocument(cache, deleted.employee, id);
    },
    onChanged: onDeleted,
    // The People tab's lists sort, filter, count and page on the server, so they read again.
    refetch: [DocumentListDocument, DocumentPeopleDocument],
  });
  const total = documents.length;
  const reason = refusalText(error);
  const someDeleted = left.length < total;
  const confirm = async () => {
    if (!(await run())) return;
    toast.success(doneText(total, someMissing.current));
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
            {someDeleted
              ? t("documents.delete.someDeleted", {
                  deleted: String(total - left.length),
                  total: String(total),
                })
              : t("documents.delete.title", {
                  name: total === 1 ? documents[0]!.document.name : documentsText(total),
                })}
          </AlertDialogTitle>
          {!someDeleted && <AlertDialogDescription>{deleteBody(documents)}</AlertDialogDescription>}
        </AlertDialogHeader>
        {reason && (
          <p role="alert" className="text-sm text-destructive">
            {someDeleted ? leftUndeletedText(left, reason) : reason}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={running}>
            {t(someDeleted ? "documents.delete.close" : "documents.add.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={running}
            onClick={() => void confirm()}
          >
            {t(someDeleted ? "documents.delete.retry" : "documents.delete.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function doneText(total: number, someMissing: boolean): string {
  if (total === 1) return t(someMissing ? "documents.delete.gone" : "documents.delete.deleted");
  return t(someMissing ? "documents.delete.goneSeveral" : "documents.delete.deletedSeveral", {
    count: String(total),
  });
}
