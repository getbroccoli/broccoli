import type { ComponentRenderProps } from "@json-render/react";
import { Markdown } from "@getbroccoli/web-sdk/markdown";
import { useRecordAttachments } from "@getbroccoli/web-sdk/records";

import { idOf } from "./idOf";
import { usePageRecord } from "./usePageRecord";

type Props = { recordType: string; recordId: unknown; field: string };

/**
 * One record's Markdown field as formatted text, with the record's attachments so an
 * `attachment:` image shows; nothing while it loads, when empty or unreadable.
 */
export function MarkdownPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId, field: name } = element.props;
  const id = idOf(recordId);
  const record = usePageRecord(recordType, id, [name]);
  // shortcut: only the first page of a record's attachments loads here, so an image named on a
  // later page shows as text; the page's Attachments block can load the rest.
  const { attachments } = useRecordAttachments(recordType, id ?? "");
  if (record.status !== "ready") return null;
  const text = record.values[name];
  if (typeof text !== "string" || text === "") return null;
  return <Markdown text={text} attachments={attachments} />;
}
