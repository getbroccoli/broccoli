import type { ComponentRenderProps } from "@json-render/react";
import { RecordAttachments } from "@getbroccoli/web-sdk/records";

import { idOf } from "./idOf";

type Props = { recordType: string; recordId: unknown };

/** A record's attachments, as the web SDK's component draws them; nothing without a picked id. */
export function AttachmentsPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId } = element.props;
  const id = idOf(recordId);
  if (!id) return null;
  return <RecordAttachments recordType={recordType} recordId={id} />;
}
