import type { ComponentRenderProps } from "@json-render/react";
import { Markdown } from "@getbroccoli/web-sdk/markdown";
import { useRecordAttachments } from "@getbroccoli/web-sdk/records";

import { filesOwnerOf } from "./filesOwnerOf";
import { idOf } from "./idOf";
import { usePageRecord } from "./usePageRecord";

type Props = { recordType: string; recordId: unknown; field: string };

/**
 * One record's Markdown field as formatted text, with the attachments of the record the text comes
 * from so an `attachment:` image shows; nothing while it loads, when empty or unreadable.
 */
export function MarkdownPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId, field: name } = element.props;
  const id = idOf(recordId);
  const record = usePageRecord(recordType, id, [name]);
  // shortcut: only the first page of a record's attachments loads here, so an image named on a
  // later page shows as text; the page's Attachments block can load the rest.
  const files =
    record.status === "ready" && id
      ? filesOwnerOf({ recordType, recordId: id }, name, record.type.fields, record.values)
      : null;
  const { attachments } = useRecordAttachments(
    files?.recordType ?? recordType,
    files?.recordId ?? "",
  );
  if (record.status !== "ready") return null;
  const text = record.values[name];
  if (typeof text !== "string" || text === "") return null;
  return <Markdown text={text} attachments={attachments} />;
}
