import { useQuery } from "@apollo/client/react";
import type { UseRecordImportSheet } from "@getbroccoli/web-sdk/records";

import { RecordListTypeDocument } from "@/__generated__/graphql";

import { useImportSheet } from "./useImportSheet";

/** The app's spreadsheet import, for a module's own screen. */
export const useRecordImportSheet: UseRecordImportSheet = ({ recordType, onCreated }) => {
  // Record types change only with a module or a custom field, which evict them.
  const types = useQuery(RecordListTypeDocument, { fetchPolicy: "cache-first" });
  const imports = useImportSheet(
    types.data?.recordTypes.find((type) => type.recordType === recordType),
    onCreated,
  );
  // After a failed read the press reads again, so the button is never off without a reason.
  return types.error && !types.data ? { ...imports, open: () => void types.refetch() } : imports;
};
