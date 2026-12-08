import { useRef, useState } from "react";
import { toast } from "sonner";

import { RecordAttachmentDeleteDocument } from "../../__generated__/graphql";
import { t } from "../../copy";
import { usePayloadMutation } from "../../data";
import { dayMonthYear } from "../../format";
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
import { attachmentRefusalOf, attachmentUploadErrorText } from "./attachmentRefusal";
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

/**
 * A record's attachments as the viewer may see them: each opens as a download, and Add file and
 * Delete show only to a viewer who may update the record.
 */
export function RecordAttachments({ recordType, recordId }: Props) {
  const { data, refetch, fetchMore, client } = useAttachmentsQuery(recordType, recordId);
  const [uploading, setUploading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [remove, { loading: deleting }] = usePayloadMutation(RecordAttachmentDeleteDocument, {
    update: (cache, _result, { variables }) => {
      if (variables?.id) forgetRecordAttachment(cache, String(variables.id));
    },
    refetch: [RECORD_ATTACHMENTS_QUERY, RECORD_HISTORY_QUERY],
  });
  const { attachments, canChange, hasNextPage } = attachmentsOf(data);
  const chosen = attachments.find(({ id }) => id === deletingId) ?? null;

  const upload = (file: File) => {
    const refusal = attachmentRefusalOf(file);
    if (refusal) {
      toast.error(attachmentUploadErrorText(refusal));
      return;
    }
    setUploading(true);
    void uploadFile(file, recordType, recordId)
      .then(async (failure) => {
        if (failure !== null) {
          toast.error(attachmentUploadErrorText(failure));
          return;
        }
        toast.success(t("attachments.added"));
        await Promise.all([refetch(), client.refetchQueries({ include: [RECORD_HISTORY_QUERY] })]);
      })
      .catch(() => toast.error(t("attachments.uploadFailed")))
      .finally(() => setUploading(false));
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
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={uploading}
            onClick={() => input.current?.click()}
          >
            {t("attachments.add")}
          </Button>
        )}
      </div>
      {attachments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("attachments.empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card text-sm">
          {attachments.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
              <a
                href={file.url}
                download={file.name}
                title={file.name}
                className="min-w-0 max-w-full truncate font-medium underline underline-offset-4"
              >
                {file.name}
              </a>
              <span className="shrink-0 text-muted-foreground">{byteSizeText(file.sizeBytes)}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {addedText(file.addedBy, file.addedAt)}
              </span>
              {canChange && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={t("attachments.deleteFile", { name: file.name })}
                  onClick={() => setDeletingId(file.id)}
                >
                  {t("attachments.delete")}
                </Button>
              )}
            </li>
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
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) upload(file);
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
    </section>
  );
}

/** Posts the file to the upload route; its refusal code, or null once stored. */
async function uploadFile(
  file: File,
  recordType: string,
  recordId: string,
): Promise<string | null> {
  const query = new URLSearchParams({ recordType, recordId, name: file.name });
  const response = await fetch(`/api/record-attachments?${query.toString()}`, {
    method: "POST",
    body: file,
    credentials: "same-origin",
  });
  if (response.ok) return null;
  const body = (await response.json().catch(() => null)) as { code?: string } | null;
  return body?.code ?? "";
}

/** A file's size as a short label, in bytes below a kilobyte and in megabytes above. */
function byteSizeText(sizeBytes: number): string {
  return sizeBytes < 1024 ? `${sizeBytes} B` : `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Who added a file and when, in one sentence. */
function addedText(addedBy: { kind: string; email: string | null }, addedAt: string): string {
  const name =
    addedBy.kind === "BROCCOLI_ITSELF"
      ? t("attachments.broccoli")
      : (addedBy.email ?? t("attachments.someone"));
  return t("attachments.addedBy", { name, date: dayMonthYear(addedAt.slice(0, 10)) });
}
