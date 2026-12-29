import {
  PastRecordExportsDocument,
  type PastRecordExportsQuery,
} from "../../__generated__/graphql";
import { useQuery } from "../../data";

export type PastExport = PastRecordExportsQuery["pastRecordExports"]["edges"][number]["node"];

/** Everyone's exports of a record type, newest first. */
export function usePastExports(recordType: string) {
  const { data, loading, error, refetch, fetchMore } = useQuery(PastRecordExportsDocument, {
    variables: { recordType },
    // The export just made, or a colleague's, shows when the list opens again.
    fetchPolicy: "cache-and-network",
  });
  const page = data?.pastRecordExports;
  const loadMore = () =>
    fetchMore({
      variables: { after: page?.pageInfo.endCursor },
      updateQuery: (current, { fetchMoreResult }) => ({
        pastRecordExports: {
          ...fetchMoreResult.pastRecordExports,
          edges: [...current.pastRecordExports.edges, ...fetchMoreResult.pastRecordExports.edges],
        },
      }),
    });
  return {
    exports: page?.edges.map(({ node }) => node),
    loading,
    failed: Boolean(error),
    retry: () => void refetch(),
    loadMore: page?.pageInfo.hasNextPage ? loadMore : undefined,
  };
}
