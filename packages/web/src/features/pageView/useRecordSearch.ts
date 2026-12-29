import { useQuery } from "@apollo/client/react";

import { RecordPickerOptionsDocument } from "@/__generated__/graphql";
import { usePersonSearch } from "@/features/employees";

/** A search of one record type's readable records by title, read only while `active`. */
export function useRecordSearch(
  recordType: string | null | undefined,
  { active = true, openOnly }: { active?: boolean; openOnly?: boolean } = {},
) {
  const { search, setSearch, typed, query } = usePersonSearch();
  const { data, previousData, loading, error } = useQuery(RecordPickerOptionsDocument, {
    variables: { recordType: recordType ?? "", titleContains: query || null, openOnly },
    skip: !active || !recordType,
    // Records of any type list here as rows, which a nudge cannot place.
    fetchPolicy: "cache-and-network",
  });
  return {
    search,
    setSearch,
    records: (data ?? previousData)?.records.edges.map(({ node }) => node) ?? [],
    // The rows on screen answer the previous search until this one settles, so they pick nothing.
    settled: query === typed && !loading && Boolean(data),
    failed: Boolean(error),
  };
}
