import { useEffect, useReducer, useRef, useState } from "react";
import { toast } from "sonner";

import { RecordAttachmentDeleteDocument } from "../../__generated__/graphql";
import { t } from "../../copy";
import { usePayloadMutation } from "../../data";
import { RECORD_HISTORY_QUERY } from "../recordHistoryQuery";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from "../../ui";
import { AttachmentFileRow } from "./AttachmentFileRow";
import { AttachmentPreviewSheet } from "./AttachmentPreviewSheet";
import { attachmentRefusalOf, attachmentUploadErrorText } from "./attachmentRefusal";
import {
  sendAttachment,
  type UploadRow,
  UPLOAD_ABORTED,
  uploadRowsReducer,
} from "./attachmentUpload";
import { AttachmentUploadRow } from "./AttachmentUploadRow";
import { forgetRecordAttachment } from "./cache";
import {
  attachmentsOf,
  loadMoreAttachments,
  RECORD_ATTACHMENTS_QUERY,
  useAttachmentsQuery,
} from "./useAttachmentsQuery";

type Props = {
  recordType: string;
  recordId: string;
};

/** The extensions an upload accepts, as the server lists them. */
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.heic,.docx,.xlsx,.txt,.md,.csv,.json";

/** One record's attachments and its running uploads, both gone when the viewer leaves the record. */
export function RecordAttachmentsSection({ recordType, recordId }: Props) {
  const { data, refetch, fetchMore, client } = useAttachmentsQuery(recordType, recordId);
  const [rows, dispatch] = useReducer(uploadRowsReducer, []);
  const [loadingMore, setLoadingMore] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const cancels = useRef(new Map<string, () => void>());
  const nextRowId = useRef(0);
  const [remove, { loading: deleting }] = usePayloadMutation(RecordAttachmentDeleteDocument, {
    update: (cache, _result, { variables }) => {
      if (variables?.id) forgetRecordAttachment(cache, String(variables.id));
    },
    refetch: [RECORD_ATTACHMENTS_QUERY, RECORD_HISTORY_QUERY],
  });
  const { attachments, canChange, hasNextPage } = attachmentsOf(data);
  const opened = attachments.find(({ id }) => id === openedId) ?? null;
  const chosen = attachments.find(({ id }) => id === deletingId) ?? null;

  useEffect(
    () => () => {
      cancels.current.forEach((cancel) => cancel());
      cancels.current.clear();
    },
    [],
  );

  const startUpload = (id: string, file: File) => {
    const { result, cancel } = sendAttachment(file, recordType, recordId, (percent) =>
      dispatch({ type: "progress", id, percent }),
    );
    cancels.current.set(id, cancel);
    void result.then((failure) => {
      cancels.current.delete(id);
      if (failure === UPLOAD_ABORTED) return;
      if (failure !== null) {
        dispatch({ type: "fail", id, code: failure });
        return;
      }
      dispatch({ type: "remove", id });
      toast.success(t("attachments.added"));
      void Promise.all([
        refetch(),
        client.refetchQueries({ include: [RECORD_HISTORY_QUERY] }),
      ]).catch(() => toast.error(t("attachments.refreshFailed")));
    });
  };

  const upload = (file: File) => {
    const refusal = attachmentRefusalOf(file);
    if (refusal) {
      toast.error(attachmentUploadErrorText(refusal));
      return;
    }
    const id = `upload-${nextRowId.current++}`;
    dispatch({ type: "add", id, file });
    startUpload(id, file);
  };

  const cancelUpload = (id: string) => {
    cancels.current.get(id)?.();
    cancels.current.delete(id);
    dispatch({ type: "remove", id });
  };

  const retryUpload = (row: UploadRow) => {
    dispatch({ type: "retry", id: row.id });
    startUpload(row.id, row.file);
  };

  const loadMore = () => {
    setLoadingMore(true);
    void loadMoreAttachments({ data, fetchMore })
      .catch(() => toast.error(t("attachments.loadMoreFailed")))
      .finally(() => setLoadingMore(false));
  };

  const confirmDelete = () => {
    if (!chosen) return;
    void remove({ variables: { id: chosen.id } })
      .then(() => {
        toast.success(t("attachments.deleted"));
        setDeletingId(null);
      })
      .catch(() => toast.error(t("attachments.deleteFailed")));
  };

  // A refused query shows nothing, as the component named in a spec the viewer cannot read.
  if (!data) return null;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-base font-medium">{t("attachments.title")}</h2>
        {canChange && (
          <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()}>
            {t("attachments.add")}
          </Button>
        )}
      </div>
      {rows.length > 0 && (
        <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card text-sm">
          {rows.map((row) => (
            <AttachmentUploadRow
              key={row.id}
              row={row}
              onCancel={() => cancelUpload(row.id)}
              onRetry={() => retryUpload(row)}
              onDismiss={() => dispatch({ type: "remove", id: row.id })}
            />
          ))}
        </ul>
      )}
      {attachments.length === 0 && rows.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("attachments.empty")}</p>
      )}
      {attachments.length > 0 && (
        <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card text-sm">
          {attachments.map((file) => (
            <AttachmentFileRow
              key={file.id}
              file={file}
              canChange={canChange}
              onOpen={() => setOpenedId(file.id)}
              onDelete={() => setDeletingId(file.id)}
            />
          ))}
        </ul>
      )}
      {hasNextPage && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          disabled={loadingMore}
          onClick={loadMore}
        >
          {t("attachments.more")}
        </Button>
      )}
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          files.forEach(upload);
        }}
      />
      <AlertDialog
        open={chosen !== null}
        onOpenChange={(open) => !open && !deleting && setDeletingId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("attachments.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {chosen && t("attachments.deleteBody", { name: chosen.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>
              {t("attachments.deleteCancel")}
            </AlertDialogCancel>
            <AlertDialogAction disabled={deleting} onClick={confirmDelete}>
              {t("attachments.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {opened && <AttachmentPreviewSheet file={opened} onClose={() => setOpenedId(null)} />}
    </section>
  );
}
