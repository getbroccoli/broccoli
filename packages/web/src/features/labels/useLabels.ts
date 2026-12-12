import { useQuery } from "@apollo/client/react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
  CreateLabelDocument,
  LabelRecordCountsDocument,
  LabelsDocument,
  UpdateLabelDocument,
} from "@/__generated__/graphql";

/** Archived labels remain visible on records; all consumers share a single cached catalogue. */
export function useLabels(skip = false) {
  return useQuery(LabelsDocument, { variables: { includeArchived: true }, skip });
}

export function useCreateLabel() {
  return usePayloadMutation(CreateLabelDocument, { refetch: [LabelsDocument] });
}

export function useUpdateLabel() {
  return usePayloadMutation(UpdateLabelDocument, {
    refetch: [LabelsDocument, LabelRecordCountsDocument],
  });
}
