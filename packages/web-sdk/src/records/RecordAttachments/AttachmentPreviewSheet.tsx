import { X } from "@phosphor-icons/react";
import { useState } from "react";

import { t } from "../../copy";
import type { MarkdownAttachment } from "../../markdown";
import { Button, Sheet, SheetClose, SheetContent, SheetTitle } from "../../ui";
import { AttachmentPreview } from "./AttachmentPreview";
import type { RecordAttachmentFile } from "./AttachmentFileRow";

type Props = {
  file: RecordAttachmentFile;
  text: string | null | undefined;
  attachments: readonly MarkdownAttachment[];
  /** Opens filling the viewport, and leaving that closes the Sheet. */
  startExpanded?: boolean;
  onClose: () => void;
};

/** An attachment over the page: its name and Download, the preview, then its size and who added it. */
export function AttachmentPreviewSheet({
  file,
  text,
  attachments,
  startExpanded = false,
  onClose,
}: Props) {
  const [expanded, setExpanded] = useState(startExpanded);
  const collapse = startExpanded ? onClose : () => setExpanded(false);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        // A browser may also pass the page the Escape that ends its full screen.
        if (open || document.fullscreenElement) return;
        if (expanded) collapse();
        else onClose();
      }}
    >
      <SheetContent
        className={expanded ? "inset-0 w-full max-w-none rounded-none border-0" : undefined}
      >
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
          expanded={expanded}
          onExpandedChange={(expand) => (expand ? setExpanded(true) : collapse())}
        />
      </SheetContent>
    </Sheet>
  );
}
