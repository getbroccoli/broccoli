import { useQuery } from "@apollo/client/react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import { recordListsRevision } from "@/apollo";

import {
  CreateLabelDocument,
  DocumentListDocument,
  LabelRecordCountsDocument,
  LabelsDocument,
  PageRecordDocument,
  RecordHistoryDocument,
  RecordListGroupsDocument,
  RecordListRowsDocument,
  SetRecordLabelsDocument,
  UpdateLabelDocument,
} from "@/__generated__/graphql";

import { invalidateLabelCatalogue, writeRecordLabels } from "./cache";

/** Archived labels remain visible on records; all consumers share a single cached catalogue. */
export function useLabels(skip = false) {
  return useQuery(LabelsDocument, { variables: { includeArchived: true }, skip });
}

export function useCreateLabel() {
  return usePayloadMutation(CreateLabelDocument, {
    update: invalidateLabelCatalogue,
    refetch: [LabelsDocument],
    awaitRefetch: false,
  });
}

export function useUpdateLabel() {
  // Renaming a label changes its position in the database's sort order.
  return usePayloadMutation(UpdateLabelDocument, { refetch: [LabelsDocument] });
}

export function useSetRecordLabels() {
  return usePayloadMutation(SetRecordLabelsDocument, {
    update: (cache, info, context) => {
      writeRecordLabels(cache, info, context);
      if (info.data && !info.data.setRecordLabels.error) {
        recordListsRevision(recordListsRevision() + 1);
      }
    },
    // These results include server-computed fields, filters, history or counts.
    refetch: [
      PageRecordDocument,
      RecordListRowsDocument,
      RecordListGroupsDocument,
      RecordHistoryDocument,
      DocumentListDocument,
      LabelRecordCountsDocument,
    ],
    awaitRefetch: false,
  });
}
