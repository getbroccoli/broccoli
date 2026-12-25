import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { toast } from "sonner";

import {
  RecordAttachmentDeleteDocument,
  type RecordAttachmentDeleteMutation,
} from "../../__generated__/graphql";
import { t } from "../../copy";
import { PayloadFailure, usePayloadMutation } from "../../data";
import { RECORD_HISTORY_QUERY } from "../recordHistoryQuery";
import { Button } from "../../ui";
import { AttachmentList } from "./AttachmentList";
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
import { DeleteAttachmentDialog } from "./DeleteAttachmentDialog";
import {
  attachmentsOf,
  loadMoreAttachments,
  RECORD_ATTACHMENT_IMAGES_QUERY,
  refreshAfterUpload,
  useAttachmentsQuery,
} from "./useAttachmentsQuery";
import { useAttachmentPreview } from "./useAttachmentPreview";
import { SideAttachmentPreview } from "./SideAttachmentPreview";
import { useWideScreen } from "./useWideScreen";

type Props = {
  recordType: string;
  recordId: string;
  preview?: "sheet" | "side";
};

/** The extensions an upload accepts, as the server lists them. */
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.heic,.docx,.xlsx,.txt,.md,.csv,.json";

/** One record's attachments and its running uploads, both gone when the viewer leaves the record. */
export function RecordAttachmentsSection({ recordType, recordId, preview = "sheet" }: Props) {
  const { data, fetchMore, refetch, client } = useAttachmentsQuery(recordType, recordId);
  const [rows, dispatch] = useReducer(uploadRowsReducer, []);
  const [loadingMore, setLoadingMore] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const wide = useWideScreen();
  const showSidePanel = preview === "side" && wide;
  const input = useRef<HTMLInputElement>(null);
  const cancels = useRef(new Map<string, () => void>());
  const nextRowId = useRef(0);
  const [remove, { loading: deleting }] = usePayloadMutation(RecordAttachmentDeleteDocument, {
    update: (cache, { data: answer }, { variables }) => {
      const refused = answer?.records.deleteAttachment.error?.__typename === "ConflictError";
      if (variables?.id && !refused) {
        forgetRecordAttachment(cache, recordType, recordId, String(variables.id));
      }
    },
    refetch: [RECORD_ATTACHMENT_IMAGES_QUERY, RECORD_HISTORY_QUERY],
  });
  const shown = useMemo(() => attachmentsOf(data), [data]);
  const { attachments, canChange, keptReason, hasNextPage } = shown;
  const opened = attachments.find(({ id }) => id === openedId) ?? null;
  if (openedId !== null && opened === null) setOpenedId(null);
  const chosen = attachments.find(({ id }) => id === deletingId) ?? null;
  const previewState = useAttachmentPreview({ recordType, recordId, files: attachments, opened });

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
    void result.then((outcome) => {
      cancels.current.delete(id);
      if (outcome === UPLOAD_ABORTED) return;
      if (typeof outcome === "string") {
        dispatch({ type: "fail", id, code: outcome });
        return;
      }
      dispatch({ type: "remove", id });
      toast.success(t("attachments.added"));
      refreshAfterUpload({ client, recordType, recordId });
    });
  };

  const upload = (file: File) => {
    const refusal = attachmentRefusalOf(file);
    if (refusal) {
      toast.error(file.name, { description: attachmentUploadErrorText(refusal) });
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
        setOpenedId((current) => (current === chosen.id ? null : current));
        setDeletingId((current) => (current === chosen.id ? null : current));
      })
      .catch((error: unknown) => {
        const kept = keptMessageOf(error);
        toast.error(kept ?? t("attachments.deleteFailed"));
        if (kept !== null) setDeletingId(null);
        refetch().catch(() => undefined);
      });
  };

  // A refused query shows nothing, as the component named in a spec the viewer cannot read.
  if (!data) return null;
  return (
    <section className="@container flex flex-col gap-3">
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
      <div
        className={
          showSidePanel
            ? "flex flex-col gap-4 @2xl:grid @2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @2xl:items-start"
            : "flex flex-col gap-3"
        }
      >
        <div className="flex min-w-0 flex-col gap-3">
          <AttachmentList
            files={attachments}
            hasNextPage={hasNextPage}
            loadingMore={loadingMore}
            onOpen={setOpenedId}
            onDelete={canChange && keptReason === null ? setDeletingId : undefined}
            onLoadMore={loadMore}
          />
          {canChange && keptReason !== null && attachments.length > 0 && (
            <p className="text-sm text-muted-foreground">{keptReason}</p>
          )}
        </div>
        {showSidePanel && attachments.length > 0 && (
          <SideAttachmentPreview
            text={previewState.text}
            attachments={previewState.attachments}
            opened={opened}
            onClose={() => setOpenedId(null)}
          />
        )}
      </div>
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
      <DeleteAttachmentDialog
        chosen={chosen}
        deleting={deleting}
        onClose={() => setDeletingId(null)}
        onConfirm={confirmDelete}
      />
      {opened && !showSidePanel && (
        <AttachmentPreviewSheet
          file={opened}
          text={previewState.text}
          attachments={previewState.attachments}
          onClose={() => setOpenedId(null)}
        />
      )}
    </section>
  );
}

/** Why the record keeps the file, when that is what refused its delete; null for any other failure. */
function keptMessageOf(error: unknown): string | null {
  if (!(error instanceof PayloadFailure)) return null;
  const refusal = error.payloadError as RecordAttachmentDeleteFailure;
  return refusal.__typename === "ConflictError" ? refusal.message : null;
}

type RecordAttachmentDeleteFailure = NonNullable<
  RecordAttachmentDeleteMutation["records"]["deleteAttachment"]["error"]
>;
