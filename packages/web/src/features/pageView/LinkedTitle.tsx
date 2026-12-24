import { useQuery } from "@apollo/client/react";

import { RecordListLinkedTitlesDocument } from "@/__generated__/graphql";

type Props = { recordType: string; ids: string[]; id: string };

/**
 * A linked record's title, as the viewer may read it. The cells of a column ask for the same ids,
 * so Apollo reads them in one request per column.
 */
export function LinkedTitle({ recordType, ids, id }: Props) {
  const titles = useQuery(RecordListLinkedTitlesDocument, { variables: { recordType, ids } });
  return titles.data?.recordsByIds?.find((record) => record.id === id)?.title ?? null;
}
