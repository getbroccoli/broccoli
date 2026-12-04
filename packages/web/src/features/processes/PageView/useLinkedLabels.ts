import { useQuery } from "@apollo/client/react";

import {
  RecordListLinkedTitlesDocument,
  RecordListPeopleDocument,
  type RecordListPeopleQuery,
} from "@/__generated__/graphql";

import type { ListField } from "./FieldValue";

/** What a list shows for the ids it holds: linked records' titles and people's names, as the viewer may read them. */
export interface LinkedLabels {
  titles: ReadonlyMap<string, string>;
  people: ReadonlyMap<string, RecordListPeopleQuery["employeesByIds"][number]>;
}

/** Reads, once per page of rows, the titles of the records and the people its fields link to. */
export function useLinkedLabels(
  fields: readonly ListField[],
  rows: readonly { values: Record<string, unknown> }[] | undefined,
): LinkedLabels {
  const idsOf = (field: ListField | undefined) =>
    field ? [...new Set(rows?.flatMap((row) => row.values[field.name] ?? []).map(String))] : [];
  // shortcut: titles of one linked record type per list, the first link column's; upgrade when a page lists two.
  const link = fields.find((field) => field.kind === "LINK" && field.to);
  const personIds = [...new Set(fields.filter((field) => field.kind === "PERSON").flatMap(idsOf))];
  const linkIds = idsOf(link);
  const titles = useQuery(RecordListLinkedTitlesDocument, {
    variables: { recordType: link?.to ?? "", ids: linkIds },
    skip: linkIds.length === 0,
  });
  const people = useQuery(RecordListPeopleDocument, {
    variables: { ids: personIds },
    skip: personIds.length === 0,
  });
  return {
    titles: new Map(titles.data?.recordsByIds.map(({ id, title }) => [id, title])),
    people: new Map(people.data?.employeesByIds.map((person) => [person.id, person])),
  };
}
