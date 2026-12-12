import { type ApolloCache, type ApolloClient, gql, type InMemoryCache } from "@apollo/client";
import type { FragmentDefinitionNode } from "graphql";

/** A record a live message names: with its id, or by its type alone when many changed. */
export interface ChangedRecord {
  type: string;
  id?: string;
  operation?: "CREATED" | "UPDATED" | "DELETED";
}

/** Matches the app's own record objects, by the interface they implement. */
const ANY_RECORD = gql`
  fragment ChangedRecord on AnyRecord {
    id
  }
`.definitions[0] as FragmentDefinitionNode;

/** Fields that name a cached object rather than tell about it. */
const KEY_FIELDS = new Set(["__typename", "id"]);

/** This tab's id, which its requests and its live stream name, so it is not told of its own saves. */
export const TAB_ID = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
  byte.toString(16).padStart(2, "0"),
).join("");

/**
 * Marks what shows the changed records stale. A query on screen that reads a changed record reads
 * again and keeps showing the old values meanwhile; a hidden one reads from the API when shown next.
 * A created or deleted record re-reads every query on screen too, as any list or count may hold it.
 * So does a type this page cannot place, such as a module's own, and every hidden query that holds
 * the type reads again when shown, as the page cannot tell where its values show.
 */
export async function markRecordsStale(
  client: ApolloClient,
  records: readonly ChangedRecord[],
): Promise<void> {
  const cache = client.cache as InMemoryCache;
  const placed = new Set(records.filter((record) => isPlaced(cache, record)));
  const listed = records.filter((record) => !placed.has(record) || changesLists(record));
  await client.refetchQueries({
    updateCache: (cache) => {
      for (const record of records) markStale(cache, record);
      for (const typename of new Set(listed.map(({ type }) => typenameOf(type)))) {
        forgetListsOf(cache, typename);
      }
    },
    ...(listed.length > 0 ? { include: "active" } : {}),
    // A new read: one already in flight may have read the records before they changed.
    onQueryUpdated: (query) =>
      client.query({
        query: query.query,
        variables: query.variables,
        fetchPolicy: "network-only",
        context: { queryDeduplication: false },
      }),
  });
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
  const typename = typenameOf(record.type);
  const ids =
    record.id === undefined
      ? Object.keys(cache.extract() as object).filter((id) => id.startsWith(`${typename}:`))
      : [cache.identify({ __typename: typename, id: record.id })];
  for (const id of ids) {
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
