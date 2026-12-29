import type { ApolloClient, DocumentNode, InMemoryCache } from "@apollo/client";
import {
  type FragmentDefinitionNode,
  Kind,
  type OperationDefinitionNode,
  OperationTypeNode,
  type SelectionSetNode,
} from "graphql";

import {
  forgetCompanyCurrency,
  readsCompanyCurrency,
  startCurrencyRefresh,
} from "./companyCurrency";
import { recordListsRevision } from "./liveRecords";
import { createLiveQueryReader } from "./readLiveQuery";

/** What the cache holds under a query's variables: the values a store field name is made from. */
type QueryVariables = Record<string, unknown> | undefined;

/**
 * Re-reads every query on screen after the live stream reopens, keeping what each shows until its
 * new answer arrives. A change made while the stream was closed then shows without emptying the page.
 *
 * Answers are told apart by their root field, as a nudge over records tells apart a record type: an
 * answer no query on screen reads that root field of is dropped, so it reads from the API when next
 * shown. A field an on-screen query shares with a hidden one still keeps its values, as dropping it
 * would empty the screen too.
 */
export async function readAfterReconnect(client: ApolloClient): Promise<void> {
  // What a list reads outside its query, such as its groups' rows, reads again too.
  recordListsRevision(recordListsRevision() + 1);
  const cache = client.cache as InMemoryCache;
  const shown = rootFieldsShown(client);
  const attempted = new Set<string>();
  const answered = new Set<string>();
  const failed = new Set<string>();
  const readLiveQuery = createLiveQueryReader(client);
  const refreshCurrency = startCurrencyRefresh(client);
  const currencyReads: Promise<void>[] = [];
  let failure: Error | undefined;
  const refreshed = client.refetchQueries({
    include: "active",
    updateCache: (cache) => {
      forgetCompanyCurrency(cache);
      cache.modify({
        id: "ROOT_QUERY",
        fields: (value: unknown, { storeFieldName, DELETE }) =>
          shown.has(storeFieldName) ? value : DELETE,
      });
    },
    onQueryUpdated: (query) => {
      const fields = rootFieldsOf(query.query, query.variables, cache);
      for (const field of fields) attempted.add(field);
      const currency = readsCompanyCurrency(query.query);
      const read = currency ? refreshCurrency(query) : readLiveQuery(query);
      const settled = read.then(
        () => {
          for (const field of fields) answered.add(field);
        },
        (error: unknown) => {
          failure ??= error instanceof Error ? error : new Error("A read after a reconnect failed");
          for (const field of fields) failed.add(field);
        },
      );
      if (!currency) return settled;
      currencyReads.push(settled);
      return false;
    },
  });
  await Promise.all([refreshed, ...currencyReads]);
  // A failed read gives no answer, so drop what it showed, unless another read answered it, or a
  // query on screen read it here only from the cache and has no way to read it again.
  const unread = new Set([...shown].filter((field) => !attempted.has(field)));
  forgetRootFields(
    client,
    [...failed].filter((field) => !answered.has(field) && !unread.has(field)),
  );
  if (failure) throw failure;
}

/** The root fields the queries on screen read, as the cache names them. */
function rootFieldsShown(client: ApolloClient): Set<string> {
  const shown = new Set<string>();
  const cache = client.cache as InMemoryCache;
  for (const { query, variables } of client.getObservableQueries().values()) {
    for (const field of rootFieldsOf(query, variables, cache)) shown.add(field);
  }
  return shown;
}

/** Drops the answers cached under these root fields, so they read from the API when asked next. */
function forgetRootFields(client: ApolloClient, fields: readonly string[]): void {
  client.cache.modify({
    id: "ROOT_QUERY",
    fields: (value: unknown, { storeFieldName, DELETE }) =>
      fields.includes(storeFieldName) ? DELETE : value,
  });
}

/** A query's root fields, through the fragments it spreads, as the store fields they are written to. */
function rootFieldsOf(
  document: DocumentNode,
  variables: QueryVariables,
  cache: InMemoryCache,
): string[] {
  const operation = document.definitions.find(isQuery);
  return operation ? fieldsOf(operation.selectionSet, document, variables, cache) : [];
}

function fieldsOf(
  selectionSet: SelectionSetNode,
  document: DocumentNode,
  variables: QueryVariables,
  cache: InMemoryCache,
): string[] {
  return selectionSet.selections.flatMap((selection) => {
    if (selection.kind === Kind.FIELD) {
      const { name } = selection;
      return [
        cache.policies.getStoreFieldName({
          // The parent type of a root field, which field policies are named by.
          typename: "Query",
          fieldName: name.value,
          field: selection,
          variables,
        }),
      ];
    }
    if (selection.kind === Kind.INLINE_FRAGMENT) {
      return fieldsOf(selection.selectionSet, document, variables, cache);
    }
    const fragment = fragmentIn(document, selection.name.value);
    return fragment ? fieldsOf(fragment.selectionSet, document, variables, cache) : [];
  });
}

function fragmentIn(document: DocumentNode, name: string): FragmentDefinitionNode | undefined {
  return document.definitions.find(
    (definition): definition is FragmentDefinitionNode =>
      definition.kind === Kind.FRAGMENT_DEFINITION && definition.name.value === name,
  );
}

function isQuery(
  definition: DocumentNode["definitions"][number],
): definition is OperationDefinitionNode {
  return (
    definition.kind === Kind.OPERATION_DEFINITION &&
    definition.operation === OperationTypeNode.QUERY
  );
}
