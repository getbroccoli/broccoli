import { useMemo } from "react";

import { t } from "../../copy";
import { Markdown, type MarkdownAttachment } from "../../markdown";
import { usePreviewText } from "../previewText";
import { PreviewUnavailable } from "./PreviewUnavailable";

type Props = {
  name: string;
  url: string;
  sizeBytes?: number;
  attachments?: readonly MarkdownAttachment[];
};

/** A Markdown file's body, read from its authorized URL and drawn with the safe Markdown renderer. */
export function MarkdownAttachmentPreview({ name, url, sizeBytes, attachments }: Props) {
  const text = usePreviewText(url, sizeBytes);
  const rendered = useMemo(
    () =>
      text === null || text === undefined ? null : (
        <Markdown text={text} attachments={attachments} />
      ),
    [text, attachments],
  );
  if (text === null) {
    return (
      <PreviewUnavailable message={t("filePreview.markdownUnavailable")} name={name} url={url} />
    );
  }
  if (text === undefined) {
    return (
      <p className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
        {t("filePreview.loading")}
      </p>
    );
  }
  return <div className="flex-1 overflow-auto p-4">{rendered}</div>;
}
