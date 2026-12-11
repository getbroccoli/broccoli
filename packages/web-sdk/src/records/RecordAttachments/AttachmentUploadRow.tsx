import { X } from "@phosphor-icons/react";

import { t } from "../../copy";
import { Button } from "../../ui";
import { FileMark } from "./AttachmentFileRow";
import { attachmentUploadErrorText } from "./attachmentRefusal";
import type { UploadRow } from "./attachmentUpload";

type Props = {
  row: UploadRow;
  onCancel: () => void;
  onRetry: () => void;
  onDismiss: () => void;
};

/**
 * One running upload, laid out as the stored file it becomes: its progress in place of the size,
 * with a thin bar along the bottom and × to cancel; or its refusal with Retry and Dismiss.
 */
export function AttachmentUploadRow({ row, onCancel, onRetry, onDismiss }: Props) {
  const name = row.file.name;
  return (
    <li className="relative flex items-center gap-2.5 px-3 py-2.5">
      <FileMark />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium" title={name}>
          {name}
        </p>
        {row.failure === null ? (
          <p className="text-[12.5px] text-muted-foreground tabular-nums">
            {t("attachments.uploadingPercent", { percent: String(row.percent) })}
          </p>
        ) : (
          <p className="text-[12.5px] text-destructive">
            {attachmentUploadErrorText(row.failure)}
          </p>
        )}
      </div>
      {row.failure === null ? (
        <>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            className="text-muted-foreground"
            aria-label={t("attachments.cancelFile", { name })}
            onClick={onCancel}
          >
            <X aria-hidden />
          </Button>
          <div
            role="progressbar"
            aria-label={t("attachments.uploading", { name })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={row.percent}
            className="absolute inset-x-0 bottom-0 h-0.5 bg-muted"
          >
            <div className="h-full bg-brand" style={{ width: `${row.percent}%` }} />
          </div>
        </>
      ) : (
        <>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={t("attachments.retryFile", { name })}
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
