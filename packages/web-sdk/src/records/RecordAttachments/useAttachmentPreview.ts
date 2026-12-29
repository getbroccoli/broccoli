import { useMemo, useState } from "react";

import { RecordAttachmentImagesDocument } from "../../__generated__/graphql";
import { useQuery } from "../../data";
import { isMarkdownMimeType, usePreviewText } from "../previewText";
import type { RecordAttachmentFile } from "./AttachmentFileRow";
import { attachmentIdsInMarkdown, mergeMarkdownAttachments } from "./attachmentMarkdown";
import { isCsvMimeType } from "./csvPreviewRows";

/** The most attachment references one Markdown preview asks the server to resolve. */
const MAX_REFERENCED_ATTACHMENTS = 1_000;

type Props = {
  recordType?: string;
  recordId?: string;
  files: readonly RecordAttachmentFile[];
  opened: RecordAttachmentFile | null;
};

/**
 * The selected attachment's preview state, above the layouts that show it: its text when it is a
 * CSV or Markdown file, the record's attachments including images named in the Markdown, and
 * whether it fills the viewport inside the page, where the browser has no full screen.
 */
export function useAttachmentPreview({ recordType, recordId, files, opened }: Props): {
  text: string | null | undefined;
  attachments: ReturnType<typeof mergeMarkdownAttachments>;
  expanded: boolean;
  onToggleExpanded: () => void;
} {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const openedId = opened?.id ?? null;
  // A file picked again later opens in its usual place, even one that left the list while expanded.
  if (expandedId !== null && expandedId !== openedId) setExpandedId(null);
  const expanded = openedId !== null && openedId === expandedId;
  const readsText =
    opened !== null && (isMarkdownMimeType(opened.mimeType) || isCsvMimeType(opened.mimeType));
  const text = usePreviewText(
    readsText ? opened.url : "",
    readsText ? opened.sizeBytes : undefined,
  );
  const markdown = opened !== null && isMarkdownMimeType(opened.mimeType);
  const ids = useMemo(
    () =>
      markdown && typeof text === "string"
        ? attachmentIdsInMarkdown(text).slice(0, MAX_REFERENCED_ATTACHMENTS)
        : [],
    [markdown, text],
  );
  const lookup = useQuery(RecordAttachmentImagesDocument, {
    variables: { recordType: recordType ?? "", recordId: recordId ?? "", ids },
    // Keep referenced-image lookups out of the attachment list's cache entry.
    fetchPolicy: "no-cache",
    skip: !recordType || !recordId || ids.length === 0,
  });
  const found = lookup.data?.recordAttachments.byIds;
  const attachments = useMemo(() => mergeMarkdownAttachments(files, found), [files, found]);
  return {
    text: readsText ? text : undefined,
    attachments,
    expanded,
    onToggleExpanded: () => setExpandedId(expanded ? null : openedId),
  };
}
