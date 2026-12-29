import { useQuery } from "@apollo/client/react";

import { ShownLinkRecordsDocument } from "@/__generated__/graphql";

/** The titles of the records a link field points at, by id; empty for a choice field. */
export function useLinkTitles(to: string | null | undefined): Record<string, string> {
  const { data } = useQuery(ShownLinkRecordsDocument, {
    variables: { recordType: to ?? "" },
    skip: !to,
  });
  return Object.fromEntries((data?.records.edges ?? []).map(({ node }) => [node.id, node.title]));
}
