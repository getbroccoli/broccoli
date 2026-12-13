import { useQuery } from "@apollo/client/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { portFilterOf, type RecordListProps } from "@getbroccoli/web-sdk/pages";
import {
  fieldFilterOf,
  isAvailable,
  type FilterChip,
  type FilterField,
  type FilterKind,
} from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { RecordListRowsDocument, RecordListTypeDocument } from "@/__generated__/graphql";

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
  const chipFields = filterBar ? recordFilterFields(fields) : [];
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
};

function recordFilterFields(fields: readonly ListField[]): FilterField[] {
  return fields.flatMap(({ filterable, name, label, kind, options }) => {
    const filterKind = FILTER_KINDS[kind];
    return filterable && filterKind ? [{ name, label, kind: filterKind, options }] : [];
  });
}
