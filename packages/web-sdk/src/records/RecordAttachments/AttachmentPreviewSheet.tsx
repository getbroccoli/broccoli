import { X } from "@phosphor-icons/react";

import { t } from "../../copy";
import type { MarkdownAttachment } from "../../markdown";
import { Button, Sheet, SheetClose, SheetContent, SheetTitle } from "../../ui";
import { AttachmentPreview } from "./AttachmentPreview";
import type { RecordAttachmentFile } from "./AttachmentFileRow";

type Props = {
  file: RecordAttachmentFile;
  text: string | null | undefined;
  attachments: readonly MarkdownAttachment[];
  onClose: () => void;
};

/** An attachment over the page: its name and Download, the preview, then its size and who added it. */
export function AttachmentPreviewSheet({ file, text, attachments, onClose }: Props) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent>
        <AttachmentPreview
          file={file}
          text={text}
          attachments={attachments}
          title={<SheetTitle className="min-w-0 flex-1 truncate">{file.name}</SheetTitle>}
          close={
            <SheetClose
              render={<Button variant="ghost" size="icon-sm" aria-label={t("attachments.close")} />}
            >
              <X />
            </SheetClose>
          }
        />
      </SheetContent>
    </Sheet>
  );
}
