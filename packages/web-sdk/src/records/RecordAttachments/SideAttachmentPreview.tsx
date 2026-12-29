import { X } from "@phosphor-icons/react";

import { t } from "../../copy";
import type { MarkdownAttachment } from "../../markdown";
import { Button } from "../../ui";
import { AttachmentPreview } from "./AttachmentPreview";
import type { RecordAttachmentFile } from "./AttachmentFileRow";

type Props = {
  text: string | null | undefined;
  attachments: readonly MarkdownAttachment[];
  opened: RecordAttachmentFile | null;
  onToggleExpanded: () => void;
  onClose: () => void;
};

/** The attachment preview panel beside the list on wide screens, with a prompt until one is picked. */
export function SideAttachmentPreview({
  text,
  attachments,
  opened,
  onToggleExpanded,
  onClose,
}: Props) {
  return (
    <aside className="flex h-[min(70vh,40rem)] min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-sm">
      {opened ? (
        <AttachmentPreview
          file={opened}
          text={text}
          attachments={attachments}
          title={
            <h2 className="min-w-0 flex-1 truncate font-heading text-base font-medium">
              {opened.name}
            </h2>
          }
          close={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("attachments.close")}
              onClick={onClose}
            >
              <X />
            </Button>
          }
          // Filling the page happens in a Sheet over this panel, which keeps its own page beneath.
          expanded={false}
          onToggleExpanded={onToggleExpanded}
        />
      ) : (
        <div className="flex flex-1 items-center justify-center p-6">
          <p className="text-sm text-muted-foreground">{t("attachments.previewEmpty")}</p>
        </div>
      )}
    </aside>
  );
}
