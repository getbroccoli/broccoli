import { toast } from "sonner";

import { useSetRecordLabels } from "@/features/labels";
import { t } from "@/i18n";

/** Labels a document just stored, null when its id is not known; a failure is only said, once. */
export function useAddLabels(labelIds: readonly string[]) {
  const [setLabels] = useSetRecordLabels();
  return async (recordId: string | null) => {
    if (labelIds.length === 0) return;
    if (!recordId) return sayLabelsFailed();
    const input = { recordType: "DOCUMENT" as const, recordId, labelIds: [...labelIds] };
    await setLabels({ variables: { input } }).catch(sayLabelsFailed);
  };
}

function sayLabelsFailed() {
  toast.error(t("documents.add.labelsFailed"), { id: "document-labels-failed" });
}
