import {
  type ApolloCache,
  type ApolloClient,
  gql,
  type InMemoryCache,
  makeVar,
  type ObservableQuery,
} from "@apollo/client";
import type { FragmentDefinitionNode } from "graphql";

import {
  forgetCompanyCurrency,
  readsCompanyCurrency,
  startCurrencyRefresh,
} from "./companyCurrency";
import { createLiveQueryReader } from "./readLiveQuery";

/** Marks what a feature caches beyond the graph stale when a record changes. */
export type ChangedRecordHandler = (cache: ApolloCache, record: ChangedRecord) => void;

/** A record a live message names: with its id, or by its type alone when many changed. */
export interface ChangedRecord {
  type: string;
  id?: string;
  operation?: "CREATED" | "UPDATED" | "DELETED";
}

/** Whether a live message can affect module pages or other queries beyond its named records. */
export function hasBroadRecordChange(records: readonly ChangedRecord[]): boolean {
  return records.some(({ type }) => type !== "agent_activity" && type !== "company.currency");
}

/** Grows with every live change a record list may show, for lists whose rows the cache does not hold, such as a grouped list's. */
export const recordListsRevision = makeVar(0);

/** Grows with every call the person's agents make, which no record list shows. */
export const agentActivityRevision = makeVar(0);

/** Matches the app's own record objects, by the interface they implement. */
const ANY_RECORD = gql`
  fragment ChangedRecord on AnyRecord {
    id
  }
`.definitions[0] as FragmentDefinitionNode;

/** Fields that name a cached object rather than tell about it. */
const KEY_FIELDS = new Set(["__typename", "id", "recordType"]);

/** The changes the latest fresh read of an open query is reading, kept until that read succeeds. */
const pendingReads = new WeakMap<ObservableQuery, { changes: readonly ChangedRecord[] }>();

const changedRecordHandlers: ChangedRecordHandler[] = [];

/** Adds a feature's own stale marking for a record change, such as a page cached as JSON. */
export function onRecordChanged(handler: ChangedRecordHandler): void {
  changedRecordHandlers.push(handler);
}

/** This tab's id, which its requests and its live stream name, so it is not told of its own saves. */
export const TAB_ID = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
  byte.toString(16).padStart(2, "0"),
).join("");

/**
 * Marks what shows the changed records stale. A query on screen that reads a changed record reads
 * again and keeps showing the old values meanwhile; a hidden one reads from the API when shown next.
 * A created or deleted record re-reads every query on screen too, as any list or count may hold it.
 * So does a type this page cannot place, such as a module's own, and every hidden query that holds
 * the type reads again when shown, as the page cannot tell where its values show. A message whose
 * rows only show through the fields that hold them, such as an agent's own activity, passes
 * `everyOpenQuery: false`, so only the queries those fields belong to read again. A query the
 * caller reads again itself (`readElsewhere`) is left alone, so its data refreshes once. A query
 * whose answer can gain a record it does not hold yet names the types that may add one, with
 * `context: { readAgainOn: ["time_off"] }`, and reads again when any record of them changes.
 */
export async function markRecordsStale(
  client: ApolloClient,
  records: readonly ChangedRecord[],
  {
    everyOpenQuery = true,
    readElsewhere = () => false,
  }: { everyOpenQuery?: boolean; readElsewhere?: (queryName: string) => boolean } = {},
): Promise<void> {
  const recordChanges = records.filter(({ type }) => type !== "company.currency");
  if (hasBroadRecordChange(records)) recordListsRevision(recordListsRevision() + 1);
  if (records.some(({ type }) => type === "agent_activity")) {
    agentActivityRevision(agentActivityRevision() + 1);
  }
  const cache = client.cache as InMemoryCache;
  const placed = new Set(recordChanges.filter((record) => isPlaced(cache, record)));
  const listed = recordChanges.filter((record) => !placed.has(record) || changesLists(record));
  const refreshCurrency = records.some(({ type }) => type === "company.currency")
    ? startCurrencyRefresh(client)
    : undefined;
  const currencyReads = new Set<Promise<void>>();
  const readLiveQuery = createLiveQueryReader(client);
  const freshReads = new Set<Promise<unknown>>();
  const requestedQueries = new Set<ObservableQuery>();
  const requestRead = (query: ObservableQuery) => {
    if (requestedQueries.has(query)) return;
    requestedQueries.add(query);
    if (readElsewhere(query.queryName ?? "")) {
      pendingReads.delete(query);
      return;
    }
    if (refreshCurrency && readsCompanyCurrency(query.query)) {
      pendingReads.delete(query);
      currencyReads.add(refreshCurrency(query));
      return;
    }

    const read = readLiveQuery(query);
    freshReads.add(read);
    trackPendingRead(query, recordChanges, read);
  };
  const refreshed = client.refetchQueries({
    updateCache: (cache) => {
      for (const record of records) {
        if (record.type === "company.currency") {
          forgetCompanyCurrency(cache);
          cache.evict({ fieldName: "recordTypes" });
          forgetHistoryOf(cache, { type: "company" });
          continue;
        }
        markStale(cache, record);
        forgetHistoryOf(cache, record);
        for (const handler of changedRecordHandlers) handler(cache, record);
      }
      for (const typename of new Set(listed.map(({ type }) => typenameOf(type)))) {
        forgetListsOf(cache, typename);
      }
    },
    ...(listed.length > 0 && everyOpenQuery ? { include: "active" } : {}),
    // A new read: one already in flight may have read the records before they changed.
    onQueryUpdated: (query) => {
      requestRead(query);
      // Keeps the stale update from reaching the watcher, which would otherwise start a second
      // request while the fresh read runs; the fresh answer's cache write updates it instead.
      return false;
    },
  });
  // Fields an earlier read failed to refresh or is still refreshing no longer change in the cache,
  // so read those queries again here when this change touches what they are reading. A query that
  // names the changed type itself is read again too.
  for (const query of client.getObservableQueries("active")) {
    const pending = pendingReads.get(query);
    const unfinished = pending !== undefined && recordsOverlap(pending.changes, recordChanges);
    if (unfinished || readsAgainOn(query, recordChanges)) requestRead(query);
  }
  await Promise.all([refreshed, ...currencyReads, ...freshReads]);
}

function trackPendingRead(
  query: ObservableQuery,
  recordChanges: readonly ChangedRecord[],
  read: Promise<unknown>,
): void {
  // An unrelated list refresh can start while an earlier field is still missing.
  // Keep that field eligible for another change until the latest read succeeds.
  const earlier = pendingReads.get(query)?.changes ?? [];
  const changes = earlier.filter(
    (before) =>
      !recordChanges.some((after) => before.type === after.type && before.id === after.id),
  );
  const state = { changes: [...changes, ...recordChanges] };
  pendingReads.set(query, state);
  read.then(
    () => {
      if (pendingReads.get(query) === state) pendingReads.delete(query);
    },
    () => undefined,
  );
}

/** Whether a change can touch what a failed read was refreshing. */
function recordsOverlap(
  failed: readonly ChangedRecord[],
  current: readonly ChangedRecord[],
): boolean {
  return failed.some((before) =>
    current.some(
      (after) =>
        before.type === after.type &&
        (before.id === undefined || after.id === undefined || before.id === after.id),
    ),
  );
}

/** Whether the query names a changed type as one that can add a record to its answer. */
function readsAgainOn(query: ObservableQuery, changes: readonly ChangedRecord[]): boolean {
  const types = query.options.context?.readAgainOn as readonly string[] | undefined;
  return types !== undefined && changes.some(({ type }) => types.includes(type));
}

/** Whether the record is one of the app's own record objects, whose cache id this page knows. */
function isPlaced(cache: InMemoryCache, { type }: ChangedRecord): boolean {
  const typename = typenameOf(type);
  return typename !== "RecordRow" && cache.policies.fragmentMatches(ANY_RECORD, typename);
}

function changesLists({ id, operation }: ChangedRecord): boolean {
  return id === undefined || operation !== "UPDATED";
}

function markStale(cache: ApolloCache, record: ChangedRecord): void {
  const idsOfType = (typename: string) =>
    record.id === undefined
      ? Object.keys(cache.extract() as object).filter((id) => id.startsWith(`${typename}:`))
      : [cache.identify({ __typename: typename, id: record.id })];
  for (const id of [...idsOfType(typenameOf(record.type)), ...recordRowIdsOf(cache, record)]) {
    if (!id) continue;
    if (record.operation === "DELETED") cache.evict({ id });
    // Keeps the object, so lists that hold it still do, without the values that changed.
    else
      cache.modify({
        id,
        fields: (value: unknown, { fieldName, DELETE }) =>
          KEY_FIELDS.has(fieldName) ? value : DELETE,
      });
  }
}

/**
 * The cached rows of the record port that show the record: the page's own parts read a record
 * through `recordsByIds`, whose rows are keyed by their record type, not by the record's type.
 */
function recordRowIdsOf(cache: ApolloCache, record: ChangedRecord): string[] {
  if (record.id !== undefined) {
    return [
      cache.identify({ __typename: "RecordRow", recordType: record.type, id: record.id }) ?? "",
    ];
  }
  // Ends with the separator, so a record type that starts the same does not match.
  const prefix = `RecordRow:${JSON.stringify({ recordType: record.type }).slice(0, -1)},`;
  return Object.keys(cache.extract() as object).filter((id) => id.startsWith(prefix));
}

/**
 * Drops the record's cached history, which is no object of the record's: a line another person
 * added reads again when the history shows next.
 */
export function forgetHistoryOf(cache: ApolloCache, record: ChangedRecord): void {
  const root = (cache.extract() as Record<string, Record<string, unknown>>).ROOT_QUERY ?? {};
  // History names a core type in capitals and a namespaced one in its exact case.
  const type = record.type.includes(".") ? record.type : record.type.toUpperCase();
  const name = `"recordType":${JSON.stringify(type)}`;
  const id = `"recordId":${JSON.stringify(record.id)}`;
  const fields = new Set(
    Object.keys(root).filter(
      (field) =>
        field.startsWith("recordHistory(") &&
        field.includes(name) &&
        (record.id === undefined || field.includes(id)),
    ),
  );
  if (fields.size === 0) return;
  cache.modify({
    id: "ROOT_QUERY",
    fields: (value: unknown, { storeFieldName, DELETE }) =>
      fields.has(storeFieldName) ? DELETE : value,
  });
}

/**
 * Drops the fields that hold objects of the type, cached apart or inside, at the root or on another
 * object such as a person's time off, so a hidden list reads again when shown. A type whose name
 * starts with it counts too, such as `DocumentCategorySetting`.
 */
function forgetListsOf(cache: ApolloCache, typename: string): void {
  const store = cache.extract() as Record<string, Record<string, unknown>>;
  const holds = [`"__ref":"${typename}`, `"__typename":"${typename}`];
  for (const [id, fields] of Object.entries(store)) {
    const holding = Object.keys(fields).filter(
      (field) =>
        !KEY_FIELDS.has(field) &&
        holds.some((held) => JSON.stringify(fields[field]).includes(held)),
    );
    if (holding.length === 0) continue;
    cache.modify({
      id,
      fields: (value: unknown, { storeFieldName, DELETE }) =>
        holding.includes(storeFieldName) ? DELETE : value,
    });
  }
}

/** The GraphQL type of a record type: `time_off` is `TimeOff`. */
function typenameOf(type: string): string {
  return type.replace(/(?:^|_)([a-z])/g, (_, letter: string) => letter.toUpperCase());
}
