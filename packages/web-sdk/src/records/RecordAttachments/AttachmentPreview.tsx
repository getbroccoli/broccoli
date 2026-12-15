import type { ReactNode } from "react";

import { t } from "../../copy";
import { byteSizeText } from "../../format";
import type { MarkdownAttachment } from "../../markdown";
import { buttonVariants } from "../../ui";
import { FilePreview } from "../FilePreview";
import { addedText } from "./addedText";
import type { RecordAttachmentFile } from "./AttachmentFileRow";
import { CsvAttachmentPreview } from "./CsvAttachmentPreview";
import { isCsvMimeType } from "./csvPreviewRows";

type Props = {
  file: RecordAttachmentFile;
  attachments: readonly MarkdownAttachment[];
  title: ReactNode;
  close: ReactNode;
};

/** An attachment preview's header, body and footer, shared by the Sheet and the side panel. */
export function AttachmentPreview({ file, attachments, title, close }: Props) {
  return (
    <>
      <header className="flex items-start gap-3 border-b border-border p-4">
        {title}
        <a
          href={file.url}
          download={file.name}
          className={buttonVariants({ size: "sm", variant: "outline" })}
        >
          {t("filePreview.download")}
        </a>
        {close}
      </header>
      <div className="flex min-h-0 flex-1 flex-col">
        {isCsvMimeType(file.mimeType) ? (
          <CsvAttachmentPreview key={file.url} url={file.url} sizeBytes={file.sizeBytes} />
        ) : (
          <FilePreview
            key={file.url}
            name={file.name}
            url={file.url}
            mimeType={file.mimeType}
            opensInline={file.opensInline}
            sizeBytes={file.sizeBytes}
            attachments={attachments}
          />
        )}
      </div>
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border p-4 text-sm text-muted-foreground">
        <p>{byteSizeText(file.sizeBytes)}</p>
        <p>{addedText(file.addedBy, file.addedAt)}</p>
      </footer>
    </>
  );
}
