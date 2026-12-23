import { FilePreview, useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = { recordType: string; recordId: string };

/** A record's first file with a link to each of its files, or that it has none. */
export function RecordFilePreview({ recordType, recordId }: Props) {
  const { attachments, loading, error } = useRecordAttachments(recordType, recordId);
  const file = attachments[0];
  if (loading && !file) return <Skeleton className="h-80 rounded-xl" />;
  if (!file) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
        {error ? t("tasks.approval.filesFailed") : t("tasks.approval.noFiles")}
      </p>
    );
  }
  return (
    <figure className="flex flex-col gap-3">
      <div className="flex h-[60vh] flex-col overflow-hidden rounded-xl border border-border">
        <FilePreview {...file} />
      </div>
      <figcaption className="flex flex-col gap-1 text-sm text-muted-foreground">
        {attachments.map(({ id, url, name }) => (
          <a
            key={id}
            href={url}
            target="_blank"
            rel="noreferrer"
            className="truncate hover:underline"
          >
            {name}
          </a>
        ))}
      </figcaption>
    </figure>
  );
}
