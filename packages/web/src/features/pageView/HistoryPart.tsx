import type { ComponentRenderProps } from "@json-render/react";
import { companyToday } from "@getbroccoli/web-sdk/terms";

import { RecordHistory } from "@/features/records";

import { historyDescriptionOf } from "./historyDescriptionOf";
import { idOf } from "./idOf";
import { usePageRecord } from "./usePageRecord";

type Props = { recordType: string; recordId: unknown };

/** One record's history, newest first, as the viewer may read it; nothing to a viewer who may not. */
export function HistoryPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId } = element.props;
  const id = idOf(recordId);
  const record = usePageRecord(recordType, id, []);
  // The part draws nothing until the record reads as ready, so a refused record shows no history.
  if (record.status !== "ready" || !id) return null;
  return (
    <RecordHistory
      recordType={recordType}
      recordId={id}
      description={historyDescriptionOf(record.type, companyToday())}
      titled
      freshOnOpen
    />
  );
}
