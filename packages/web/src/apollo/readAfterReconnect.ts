import type { ApolloClient, DocumentNode, InMemoryCache } from "@apollo/client";
import {
  type FragmentDefinitionNode,
  Kind,
  type OperationDefinitionNode,
  OperationTypeNode,
  type SelectionSetNode,
} from "graphql";

/** What the cache holds under a query's variables: the values a store field name is made from. */
type QueryVariables = Record<string, unknown> | undefined;

/**
 * Re-reads every query on screen after the live stream reopens, keeping what each shows until its
 * new answer arrives, and drops every answer no query on screen shows, so it reads from the API
 * when shown next. A change made while the stream was closed then shows without emptying the page.
 *
 * Answers are told apart by their root field, as a nudge over records tells them apart by type: an
 * answer no query on screen asks for is dropped whole, so it cannot show values the stream missed.
 */
export async function readAfterReconnect(client: ApolloClient): Promise<void> {
  const shown = rootFieldsShown(client);
  await client.refetchQueries({
    include: "active",
    updateCache: (cache) => {
      cache.modify({
        id: "ROOT_QUERY",
        fields: (value: unknown, { storeFieldName, DELETE }) =>
          shown.has(storeFieldName) ? value : DELETE,
      });
    },
    // A new read: one in flight may have asked before the stream dropped.
    onQueryUpdated: (query) =>
      client
        .query({
          query: query.query,
          variables: query.variables,
          fetchPolicy: "network-only",
          context: { queryDeduplication: false },
        })
        .catch((error: unknown) => {
          // A refused or failed read gives no answer: drop what it showed, as emptying the page would.
          forgetRootFields(
            client,
            rootFieldsOf(query.query, query.variables, client.cache as InMemoryCache),
          );
          throw error;
        }),
  });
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
