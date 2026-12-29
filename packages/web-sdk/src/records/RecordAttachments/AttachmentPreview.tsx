import { ArrowsInSimple, ArrowsOutSimple } from "@phosphor-icons/react";
import { type ReactNode, useEffect, useRef } from "react";
import { toast } from "sonner";

import { moduleT } from "../../copy";
import { byteSizeText } from "../../format";
import type { MarkdownAttachment } from "../../markdown";
import { Button, buttonVariants } from "../../ui";
import { FilePreview } from "../FilePreview";
import { MarkdownPreview } from "../FilePreview/MarkdownAttachmentPreview";
import { isMarkdownMimeType } from "../previewText";
import { addedText } from "./addedText";
import type { RecordAttachmentFile } from "./AttachmentFileRow";
import { CsvAttachmentPreview } from "./CsvAttachmentPreview";
import { isCsvMimeType } from "./csvPreviewRows";
import { useNativeFullScreen } from "./useNativeFullScreen";

/** The shared copy and full screen's own, kept here so the SDK's public copy gains no keys. */
const t = moduleT({
  "fullScreen.open": "Full screen",
  "fullScreen.exit": "Exit full screen",
  "fullScreen.failed":
    "Couldn’t switch to full screen. You can still preview or download the file.",
});

type Props = {
  file: RecordAttachmentFile;
  text: string | null | undefined;
  attachments: readonly MarkdownAttachment[];
  title: ReactNode;
  close: ReactNode;
  /** Whether the preview fills the viewport inside the page, where the browser has no full screen. */
  expanded: boolean;
  onToggleExpanded: () => void;
};

/** An attachment preview's header, body and footer, shared by the Sheet and the side panel. */
export function AttachmentPreview({
  file,
  text,
  attachments,
  title,
  close,
  expanded,
  onToggleExpanded,
}: Props) {
  const preview = useRef<HTMLDivElement>(null);
  const fullScreenButton = useRef<HTMLButtonElement>(null);
  const native = useNativeFullScreen(preview);
  const full = native || expanded;
  const isPdf = file.opensInline && file.mimeType === "application/pdf";

  // Escape can end full screen while focus is inside the PDF, so the button takes focus back.
  useEffect(() => {
    if (!full) return;
    const button = fullScreenButton.current;
    return () => button?.focus();
  }, [full]);

  const toggleFullScreen = () => {
    if (native) {
      void document.exitFullscreen();
    } else if (expanded || !document.fullscreenEnabled) {
      onToggleExpanded();
    } else {
      preview.current?.requestFullscreen().catch(() => toast.error(t("fullScreen.failed")));
    }
  };

  const FullScreenIcon = full ? ArrowsInSimple : ArrowsOutSimple;
  return (
    <div ref={preview} className="@container flex min-h-0 min-w-0 flex-1 flex-col bg-card">
      <header className="flex items-start gap-3 border-b border-border p-4">
        {title}
        {isPdf && (
          <Button
            ref={fullScreenButton}
            type="button"
            size="sm"
            variant="outline"
            onClick={toggleFullScreen}
          >
            <FullScreenIcon size={14} aria-hidden className="@md:hidden" />
            <span className="sr-only @md:not-sr-only">
              {t(full ? "fullScreen.exit" : "fullScreen.open")}
            </span>
          </Button>
        )}
        <a
          href={file.url}
          download={file.name}
          className={buttonVariants({ size: "sm", variant: "outline" })}
        >
          {t("filePreview.download")}
        </a>
        {!full && close}
      </header>
      <div className="flex min-h-0 flex-1 flex-col">
        {isCsvMimeType(file.mimeType) ? (
          <CsvAttachmentPreview text={text} />
        ) : isMarkdownMimeType(file.mimeType) ? (
          <MarkdownPreview name={file.name} url={file.url} text={text} attachments={attachments} />
        ) : (
          <FilePreview
            key={file.url}
            name={file.name}
            // The browser's PDF viewer then fits the page to the new width in full screen. An address
            // that already says where to open keeps its own fragment.
            url={isPdf && !file.url.includes("#") ? `${file.url}#view=FitH` : file.url}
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
    </div>
  );
}
