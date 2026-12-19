import { useQuery, useReactiveVar } from "@apollo/client/react";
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

import {
  RecordListRowsDocument,
  type RecordListRowsQueryVariables,
  RecordListTypeDocument,
} from "@/__generated__/graphql";
import { type LabelColour } from "@/__generated__/graphql";
import { recordListsRevision } from "@/apollo";
import { COLOUR_CLASSES, useLabels } from "@/features/labels";

import { cachedRecordTitle } from "../cache";
import { CREATED_BY, fieldsOf, type ListField } from "./listField";
import { listQueryOf, totalMembershipOf, type ListSearch } from "./listQueryOf";
import { useTooManyGroups } from "@/lib/listPage";
import { useRecordGroups } from "./useRecordGroups";
import { useRecordListTotal } from "./useRecordListTotal";
import { useRefetchOnRevision } from "./useRefetchOnRevision";
import { useReadIds } from "./useReadIds";
import { useRecordListId, useSavedRecordListView } from "./useSavedRecordListView";
import { usePersonalListViews } from "./usePersonalListViews";

/**
 * The list's rows: one page of them, or group by group while the list is grouped; and a reader of
 * the ids of every row it matches, for select all.
 */
function useRecordRows({
  variables,
  after,
  query,
  skip,
  clearGroup,
  membership,
  queryKey,
}: {
  variables: Omit<RecordListRowsQueryVariables, "after" | "first">;
  after: string | null;
  query: Pick<ReturnType<typeof listQueryOf>, "group" | "folded">;
  skip: boolean;
  clearGroup: () => void;
  membership: string;
  queryKey: string;
}) {
  const revision = useReactiveVar(recordListsRevision);
  const totalState = useRecordListTotal({ membership, revision, queryKey, after });
  const grouped = useRecordGroups({
    field: query.group?.name,
    folded: query.folded,
    rows: variables,
    skip,
  });
  const records = useQuery(RecordListRowsDocument, {
    variables: { ...variables, after, withTotalCount: totalState.ask },
    // A grouped list reads its rows group by group.
    skip: skip || Boolean(query.group),
    // Rows hold only the fields asked for: kept out of the cache, two lists of one record type
    // showing different fields never overwrite each other's values.
    fetchPolicy: "no-cache",
  });
  totalState.observe(records.data, records.loading ? undefined : records.data?.records.totalCount);
  useRefetchOnRevision(
    records.refetch,
    records.loading,
    revision,
    totalState.reset,
    totalState.resetPending,
  );
  const readIds = useReadIds(variables);
  const tooManyGroups = useTooManyGroups(grouped.error, query.group?.name, clearGroup);
  return {
    records,
    grouped,
    readIds,
    tooManyGroups,
    total: totalState.total,
    resetPending: totalState.resetPending,
  };
}

function useRecordListResources(props: RecordListProps) {
  const { recordType } = props;
  const types = useQuery(RecordListTypeDocument, { fetchPolicy: "cache-first" });
  const type = types.data?.recordTypes.find((each) => each.recordType === recordType);
  const search: ListSearch = useSearch({ strict: false });
  const changeSearch = useChangeSearch();
  const fields = fieldsOf(type);
  const cache = useCache();
  const hasViews = (props.views?.length ?? 0) > 0;
  const listId = useRecordListId(recordType);
  const labelOptions = useFilterLabels(fields, Boolean(props.filterBar) || hasViews);
  // A view's chips only need each field's kind and options, not the records a link chip names.
  const viewFields = viewFieldsOf(
    Boolean(props.filterBar) || hasViews,
    type?.fields ?? [],
    cache,
    labelOptions,
  );
  const personal = usePersonalListViews({
    props,
    fields,
    chipFields: viewFields,
    search,
    changeSearch,
    listId,
  });
  useSavedRecordListView(
    search,
    recordType,
    personal.changeSearch,
    !hasViews && Boolean(props.toolbar || props.filterBar),
    Boolean(props.filterBar),
  );
  return { types, type, fields, cache, labelOptions, personal };
}

/** Reads one page of a record list, starting again when its query changes. */
export function useRecordList(props: RecordListProps, withAccess: boolean) {
  const { recordType, selectionField, checkField } = props;
  const { types, type, fields, cache, labelOptions, personal } = useRecordListResources(props);
  const query = personal.query;
  const viewer = useRecordListChips({
    filterBar: props.filterBar,
    query,
    fields: type?.fields ?? [],
    labelOptions,
    cache,
    setChips: personal.setChips,
  });
  const filter = [...query.filter.map(portFilterOf), ...viewer.chipFilters];
  // Who created a row is read beside its values, not as one of them.
  const createdBy = query.columns.includes(CREATED_BY.name) && fields.includes(CREATED_BY);
  const queryKey = recordListQueryKeyOf(recordType, query, filter);
  const { after, setAfter } = usePageCursor(queryKey);
  const rows = useRecordRows({
    variables: {
      recordType,
      filter,
      search: query.search,
      fields: rowFieldsOf(
        query.columns,
        [selectionField, checkField, ...controllingFieldsOf(query.columns, fields)],
        createdBy,
      ),
      order: query.order,
      withAccess,
      withCreatedBy: createdBy,
    },
    after,
    query,
    skip: !type || personal.viewsPending,
    clearGroup: () => personal.changeSearch({ group: undefined, folded: undefined }),
    membership: totalMembershipOf(recordType, filter, query.search),
    queryKey,
  });
  return {
    types,
    type,
    query,
    after,
    setAfter,
    changeSearch: personal.changeSearch,
    ...rows,
    viewer,
    personal,
  };
}

/** Reads the ids of the first `limit` records the list matches, in its order, a hundred at a time. */
function viewFieldsOf(
  offersChips: boolean,
  fields: readonly ListField[],
  cache: ApolloCache,
  labels: readonly LabelOption[],
) {
  return offersChips ? recordFilterFields(fields, [], cache, labels) : [];
}

/** The shared labels a labels chip picks from, read only for a filter bar that offers them. */
function useFilterLabels(fields: readonly ListField[], offersChips: boolean) {
  const offersLabels = offersChips && fields.some(({ kind }) => kind === "LABELS");
  return labelOptionsOf(useLabels(!offersLabels).data?.labels ?? []);
}

/** Writes a list's view, chips, sort and columns into the page address, replacing the entry. */
function useChangeSearch() {
  const navigate = useNavigate();
  return (patch: ListSearch) =>
    navigate({
      to: ".",
      search: (previous: Record<string, unknown>) => ({ ...previous, ...patch }),
      replace: true,
    });
}

/** The next page's cursor, kept only while the query it belongs to is still the open one. */
function usePageCursor(queryKey: string) {
  const [position, setPosition] = useState({ queryKey, after: null as string | null });
  const after = position.queryKey === queryKey ? position.after : null;
  const setAfter = (next: string | null) => setPosition({ queryKey, after: next });
  if (position.queryKey !== queryKey) setAfter(null);
  return { after, setAfter };
}

/** The fields that decide whether a column's field shows in a row, so a hidden one's cell stays empty. */
function controllingFieldsOf(columns: readonly string[], fields: readonly ListField[]) {
  return columns.map((name) => fields.find((field) => field.name === name)?.shownWhen?.field);
}

/** The fields a list's rows read: its columns, the fields its selection and check use, not who created them. */
function rowFieldsOf(
  columns: readonly string[],
  controlFields: readonly (string | null | undefined)[],
  createdBy: boolean,
) {
  const fields = [...new Set([...columns, ...controlFields.flatMap((name) => name ?? [])])];
  return fields.filter((name) => !(name === CREATED_BY.name && createdBy));
}

function recordListQueryKeyOf(
  recordType: string,
  query: { view: string | null; columns: string[]; order: unknown; search?: string },
  filter: readonly unknown[],
): string {
  return JSON.stringify([recordType, query.view, query.columns, filter, query.order, query.search]);
}

type ChipsInput = {
  filterBar: RecordListProps["filterBar"];
  query: ReturnType<typeof listQueryOf<ListField>>;
  fields: readonly ListField[];
  labelOptions: readonly LabelOption[];
  cache: ApolloCache;
  setChips: (chips: FilterChip[]) => void;
};

/** The filter bar's chips, the address's or the open view's, and where a change writes them. */
function useRecordListChips({
  filterBar,
  query,
  fields,
  labelOptions,
  cache,
  setChips,
}: ChipsInput) {
  const { chips, filterSlots } = query;
  const chipFields = filterBar ? recordFilterFields(fields, chips, cache, labelOptions) : [];
  const chipFilters = chips.flatMap((chip) =>
    isAvailable(chip, chipFields) ? (fieldFilterOf(chip) ?? []) : [],
  );
  const canFilter = chips.length > 0 || (filterSlots > 0 && chipFields.length > 0);
  return {
    chips,
    setChips: (next: FilterChip[]) => setChips(next),
    chipFields,
    chipFilters,
    canFilter,
  };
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
      chip.field === field &&
      (chip.operator === "isAnyOf" || chip.operator === "notAnyOf") &&
      Array.isArray(chip.value)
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
