import { X } from "@phosphor-icons/react";

import type { RecordAttachmentsQuery } from "../../__generated__/graphql";
import { t } from "../../copy";
import { byteSizeText } from "../../format";
import { Button, buttonVariants, Sheet, SheetClose, SheetContent, SheetTitle } from "../../ui";
import { FilePreview } from "../FilePreview";
import { addedText } from "./addedText";

type File = RecordAttachmentsQuery["recordAttachments"]["attachments"]["edges"][number]["node"];

type Props = {
  file: File;
  onClose: () => void;
};

/** An attachment over the page: its name and Download, the preview, then its size and who added it. */
export function AttachmentPreviewSheet({ file, onClose }: Props) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent>
        <header className="flex items-start gap-3 border-b border-border p-4">
          <SheetTitle className="min-w-0 flex-1 truncate">{file.name}</SheetTitle>
          <a
            href={file.url}
            download={file.name}
            className={buttonVariants({ size: "sm", variant: "outline" })}
          >
            {t("filePreview.download")}
          </a>
          <SheetClose
            render={<Button variant="ghost" size="icon-sm" aria-label={t("attachments.close")} />}
          >
            <X />
          </SheetClose>
        </header>
        <div className="flex min-h-0 flex-1 flex-col">
          <FilePreview
            name={file.name}
            url={file.url}
            mimeType={file.mimeType}
            opensInline={file.opensInline}
          />
        </div>
        <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border p-4 text-sm text-muted-foreground">
          <p>{byteSizeText(file.sizeBytes)}</p>
          <p>{addedText(file.addedBy, file.addedAt)}</p>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
