import { useQuery } from "@apollo/client/react";

import { RecordListLinkedTitlesDocument } from "@/__generated__/graphql";
import { ColouredTitle } from "@/features/labels";

type Props = { recordType: string; ids: string[]; id: string };

/**
 * A linked record's title after its colour's dot, as the viewer may read it. The cells of a column
 * ask for the same ids, so Apollo reads them in one request per column.
 */
export function LinkedTitle({ recordType, ids, id }: Props) {
  const titles = useQuery(RecordListLinkedTitlesDocument, { variables: { recordType, ids } });
  const linked = titles.data?.recordsByIds?.find((record) => record.id === id);
  return linked ? <ColouredTitle colour={linked.colour}>{linked.title}</ColouredTitle> : null;
}
