import type { ApolloCache, MutationUpdaterFunction } from "@apollo/client";

import {
  RecordLabelsDocument,
  type SetRecordLabelsMutation,
  type SetRecordLabelsMutationVariables,
} from "@/__generated__/graphql";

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
};
