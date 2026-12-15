import { t } from "../../copy";
import type { MarkdownAttachment } from "../../markdown";
import { isMarkdownMimeType } from "../previewText";
import { MarkdownAttachmentPreview } from "./MarkdownAttachmentPreview";
import { PreviewUnavailable } from "./PreviewUnavailable";

type Props = {
  name: string;
  url: string;
  mimeType: string;
  /** Whether the URL can be embedded directly; Markdown is fetched and rendered as text regardless. */
  opensInline: boolean;
  sizeBytes?: number;
  attachments?: readonly MarkdownAttachment[];
};

/**
 * A file's body: Markdown formatted, a PDF in a frame, an image fitted, any other type a message and
 * a Download button.
 */
export function FilePreview({ name, url, mimeType, opensInline, sizeBytes, attachments }: Props) {
  if (isMarkdownMimeType(mimeType)) {
    return (
      <MarkdownAttachmentPreview
        key={url}
        name={name}
        url={url}
        sizeBytes={sizeBytes}
        attachments={attachments}
      />
    );
  }
  if (!opensInline) {
    return <PreviewUnavailable message={t("filePreview.noPreview")} name={name} url={url} />;
  }
  if (mimeType === "application/pdf") {
    return <iframe src={url} title={name} className="size-full" />;
  }
  return (
    <div className="flex flex-1 overflow-auto p-4">
      <img src={url} alt={name} className="m-auto max-h-full max-w-full object-contain" />
    </div>
  );
}
