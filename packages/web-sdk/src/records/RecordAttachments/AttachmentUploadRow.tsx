import { t } from "../../copy";
import { Button } from "../../ui";
import { attachmentUploadErrorText } from "./attachmentRefusal";
import type { UploadRow } from "./attachmentUpload";

type Props = {
  row: UploadRow;
  onCancel: () => void;
  onRetry: () => void;
  onDismiss: () => void;
};

/** One running upload: its progress with Cancel, or its refusal with Retry and Dismiss. */
export function AttachmentUploadRow({ row, onCancel, onRetry, onDismiss }: Props) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
      <span className="min-w-0 max-w-full truncate font-medium" title={row.file.name}>
        {t("attachments.uploading", { name: row.file.name })}
      </span>
      {row.failure === null ? (
        <>
          <div
            role="progressbar"
            aria-label={t("attachments.uploading", { name: row.file.name })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={row.percent}
            className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${row.percent}%` }} />
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={t("attachments.cancelFile", { name: row.file.name })}
            onClick={onCancel}
          >
            {t("attachments.cancel")}
          </Button>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 text-destructive">
            {attachmentUploadErrorText(row.failure)}
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={t("attachments.retryFile", { name: row.file.name })}
            onClick={onRetry}
          >
            {t("attachments.retry")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onDismiss}>
            {t("attachments.dismiss")}
          </Button>
        </>
      )}
    </li>
  );
}
