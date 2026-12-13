import { useQuery } from "@apollo/client/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { portFilterOf, type RecordListProps } from "@getbroccoli/web-sdk/pages";
import { useCache } from "@getbroccoli/web-sdk/data";
import {
  fieldFilterOf,
  isAvailable,
  type FilterChip,
  type FilterField,
  type FilterKind,
} from "@getbroccoli/web-sdk/ui";
import { type ApolloCache } from "@apollo/client";
import { useState } from "react";

import { RecordListRowsDocument, RecordListTypeDocument } from "@/__generated__/graphql";
import { type LabelColour } from "@/__generated__/graphql";
import { COLOUR_CLASSES, useLabels } from "@/features/labels";

import { cachedRecordTitle } from "../cache";
import { CREATED_BY, fieldsOf, type ListField } from "./listField";
import { listQueryOf, type ListSearch } from "./listQueryOf";
import { useSavedRecordListView } from "./useSavedRecordListView";

/** Reads one page of a record list, starting again when its query changes. */
export function useRecordList(props: RecordListProps, withAccess: boolean) {
  const { recordType, selectionField, checkField } = props;
  const types = useQuery(RecordListTypeDocument, { fetchPolicy: "cache-first" });
  const type = types.data?.recordTypes.find((each) => each.recordType === recordType);
  const search: ListSearch = useSearch({ strict: false });
  const navigate = useNavigate();
  const query = listQueryOf(search, props, fieldsOf(type));
  const { columns, order } = query;
  const viewer = useRecordListChips(props, query, type?.fields ?? []);
  const filter = [...query.filter.map(portFilterOf), ...viewer.chipFilters];
  // Who created a row is read beside its values, not as one of them.
  const createdBy = columns.includes(CREATED_BY.name) && fieldsOf(type).includes(CREATED_BY);
  const queryKey = JSON.stringify([recordType, query.view, columns, filter, order]);
  const [position, setPosition] = useState({ queryKey, after: null as string | null });
  const after = position.queryKey === queryKey ? position.after : null;
  const setAfter = (next: string | null) => setPosition({ queryKey, after: next });
  if (position.queryKey !== queryKey) setAfter(null);
  const changeSearch = (patch: ListSearch) =>
    void navigate({
      to: ".",
      search: (previous: Record<string, unknown>) => ({ ...previous, ...patch }),
      replace: true,
    });
  useSavedRecordListView(search, recordType, changeSearch);
  const records = useQuery(RecordListRowsDocument, {
    variables: {
      recordType,
      filter,
      fields: [
        ...new Set([...columns, ...[selectionField, checkField].flatMap((name) => name ?? [])]),
      ].filter((name) => !(name === CREATED_BY.name && createdBy)),
      order,
      after,
      withAccess,
      withCreatedBy: createdBy,
    },
    skip: !type,
    // Rows hold only the fields asked for: kept out of the cache, two lists of one record type
    // showing different fields never overwrite each other's values.
    fetchPolicy: "no-cache",
  });
  return {
    types,
    type,
    query,
    after,
    setAfter,
    changeSearch,
    records,
    viewer,
  };
}

function useRecordListChips(
  { recordType, filterBar }: RecordListProps,
  query: ReturnType<typeof listQueryOf<ListField>>,
  fields: readonly ListField[],
) {
  const scope = JSON.stringify([recordType, query.view]);
  const [selected, setSelected] = useState<{ scope: string; chips: FilterChip[] }>({
    scope,
    chips: [],
  });
  const chips = selected.scope === scope ? selected.chips.slice(0, query.filterSlots) : [];
  const setChips = (next: FilterChip[]) => setSelected({ scope, chips: next });
  if (selected.scope !== scope) setChips([]);
  const cache = useCache();
  const catalogue = useLabels(!filterBar || !fields.some(({ kind }) => kind === "LABELS"));
  const chipFields = filterBar
    ? recordFilterFields(fields, chips, cache, labelOptionsOf(catalogue.data?.labels ?? []))
    : [];
  const chipFilters = chips.flatMap((chip) =>
    isAvailable(chip, chipFields) ? (fieldFilterOf(chip) ?? []) : [],
  );
  const canFilter = chips.length > 0 || (query.filterSlots > 0 && chipFields.length > 0);
  return { chips, setChips, chipFields, chipFilters, canFilter };
}

const FILTER_KINDS: Partial<Record<ListField["kind"], FilterKind>> = {
  TEXT: "text",
  NUMBER: "number",
  DATE: "date",
  BOOLEAN: "boolean",
  CHOICE: "choice",
  PERSON: "person",
  LABELS: "labels",
  LINK: "link",
};

/** A label as its picked chip shows it: its name in its colour. */
type LabelOption = NonNullable<FilterField["options"]>[number];

/** The bar's fields, each with the labels or records it picks: a gone one is no option, so not applied. */
function recordFilterFields(
  fields: readonly ListField[],
  chips: readonly FilterChip[],
  cache: ApolloCache,
  labels: readonly LabelOption[],
): FilterField[] {
  return fields.flatMap(({ filterable, name, label, kind, options, to }) => {
    const filterKind = FILTER_KINDS[kind];
    if (!filterable || !filterKind) return [];
    if (kind === "LABELS") return [{ name, label, kind: filterKind, options: labels }];
    if (kind === "LINK") {
      const picked = pickedRecordsOf(chips, name, to ?? null, cache);
      return [{ name, label, kind: filterKind, to, options: picked }];
    }
    return [{ name, label, kind: filterKind, options }];
  });
}

/** The records this link field's chips name, each with the title its picker cached. */
function pickedRecordsOf(
  chips: readonly FilterChip[],
  field: string,
  recordType: string | null,
  cache: ApolloCache,
) {
  if (!recordType) return [];
  const ids = new Set(
    chips.flatMap((chip) =>
      chip.field === field && chip.operator === "isAnyOf" && Array.isArray(chip.value)
        ? chip.value.filter((id): id is string => typeof id === "string")
        : [],
    ),
  );
  return [...ids].flatMap((id) => {
    const title = cachedRecordTitle(cache, recordType, id);
    return title === null ? [] : [{ id, label: title }];
  });
}

function labelOptionsOf(labels: readonly { id: string; name: string; colour: LabelColour }[]) {
  return labels.map(({ id, name, colour }) => ({
    id,
    label: name,
    className: COLOUR_CLASSES[colour],
  }));
}
