import type { ApolloCache, MutationUpdaterFunction, Reference } from "@apollo/client";

import {
  type CreateLabelMutation,
  type CreateLabelMutationVariables,
  RecordLabelsDocument,
  type SetRecordLabelsMutation,
  type SetRecordLabelsMutationVariables,
} from "@/__generated__/graphql";

export const invalidateLabelCatalogue: MutationUpdaterFunction<
  CreateLabelMutation,
  CreateLabelMutationVariables,
  ApolloCache
> = (cache, { data }) => {
  if (data?.createLabel.label) cache.evict({ id: "ROOT_QUERY", fieldName: "labels" });
};

export const writeRecordLabels: MutationUpdaterFunction<
  SetRecordLabelsMutation,
  SetRecordLabelsMutationVariables,
  ApolloCache
> = (cache, { data }, { variables }) => {
  const recordLabels = data?.setRecordLabels.recordLabels;
  if (!recordLabels || !variables) return;
  const { recordType, recordId } = variables.input;
  cache.writeQuery({
    query: RecordLabelsDocument,
    variables: { recordType, recordId },
    data: { recordLabels },
  });
  // Documents carry their labels themselves, so their lists show the change at once.
  if (recordType === "DOCUMENT") {
    cache.modify<{ labels: readonly Reference[] }>({
      id: cache.identify({ __typename: "Document", id: recordId }),
      fields: {
        labels: (_labels, { toReference }) =>
          recordLabels.labels.flatMap((label) => toReference({ ...label }) ?? []),
      },
    });
  }
};
