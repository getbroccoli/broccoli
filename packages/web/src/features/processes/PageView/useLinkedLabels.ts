import { useQuery } from "@apollo/client/react";

import {
  RecordListPeopleDocument,
  type LabelDetailsFragment,
  type RecordListPeopleQuery,
} from "@/__generated__/graphql";

import { useLabels } from "@/features/labels";

import type { ListField } from "./listField";

/** What a list shows for the ids it holds: people's names, and the ids each link column holds. */
export interface LinkedLabels {
  labels: ReadonlyMap<string, LabelDetailsFragment>;
  people: ReadonlyMap<string, RecordListPeopleQuery["employeesByIds"][number]>;
  /** Whether the people's names are still on their way. */
  peopleLoading: boolean;
  /** By link field: the ids its column holds on this page, which its cells read titles for together. */
  linkIds: ReadonlyMap<string, string[]>;
}

/** Reads, once per page of rows, the people its fields name, and gathers each link column's ids. */
export function useLinkedLabels(
  fields: readonly ListField[],
  rows: readonly { values: Record<string, unknown> }[] | undefined,
): LinkedLabels {
  const idsOf = (field: ListField) => [
    ...new Set(rows?.flatMap((row) => row.values[field.name] ?? []).map(String)),
  ];
  const personIds = [
    ...new Set(
      fields.filter((field) => field.kind === "PERSON" || field.kind === "PEOPLE").flatMap(idsOf),
    ),
  ];
  const people = useQuery(RecordListPeopleDocument, {
    variables: { ids: personIds },
    skip: personIds.length === 0,
  });
  const catalogue = useLabels(!fields.some((field) => field.kind === "LABELS"));
  const links = fields.filter((field) => field.kind === "LINK");
  return {
    labels: new Map(catalogue.data?.labels.map((label) => [label.id, label])),
    people: new Map(people.data?.employeesByIds.map((person) => [person.id, person])),
    peopleLoading: people.loading,
    linkIds: new Map(links.map((field) => [field.name, idsOf(field)])),
  };
}
