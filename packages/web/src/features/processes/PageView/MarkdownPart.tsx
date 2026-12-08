import type { ComponentRenderProps } from "@json-render/react";
import { Markdown } from "@broccoli/web-sdk/markdown";

import { idOf } from "./idOf";
import { usePageRecord } from "./usePageRecord";

type Props = { recordType: string; recordId: unknown; field: string };

/** One record's Markdown field as formatted text; nothing while it loads, when empty or unreadable. */
export function MarkdownPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId, field: name } = element.props;
  const record = usePageRecord(recordType, idOf(recordId), [name]);
  if (record.status !== "ready") return null;
  const text = record.values[name];
  if (typeof text !== "string" || text === "") return null;
  return <Markdown text={text} />;
}
