import {
  ApolloClient,
  ApolloLink,
  type FieldReadFunction,
  HttpLink,
  InMemoryCache,
  type StoreObject,
  type TypePolicies,
} from "@apollo/client";
import type { WebModuleCache } from "@getbroccoli/web-sdk/module";

import introspection from "@/__generated__/possible-types";
import { connectionTypes, typePolicies } from "@/__generated__/type-policies";

import { TAB_ID } from "./liveRecords";
import { staleSessionLink } from "./staleSessionLink";
import { unauthenticatedLink } from "./unauthenticatedLink";

interface ApolloClientOptions {
  /** Runs after a request was refused for want of a session and the cache was cleared. */
  onUnauthenticated: () => void;
  /** Each web module's cache settings, added to the app's own. */
  moduleCaches: readonly WebModuleCache[];
}

export function createApolloClient({
  onUnauthenticated,
  moduleCaches,
}: ApolloClientOptions): ApolloClient {
  const caches = [
    { possibleTypes: introspection.possibleTypes, typePolicies, connectionTypes },
    ...moduleCaches,
  ];
  return new ApolloClient({
    link: ApolloLink.from([
      staleSessionLink(),
      unauthenticatedLink(onUnauthenticated),
      new HttpLink({ uri: "/api/graphql", headers: { "x-broccoli-tab": TAB_ID } }),
    ]),
    cache: new InMemoryCache({
      possibleTypes: possibleTypesOf(caches),
      typePolicies: withLiveEdges(caches, {
        ...Object.fromEntries(caches.flatMap((cache) => Object.entries(cache.typePolicies))),
        // A value has no id, so a query naming only some of its fields, such as a manager's name,
        // must add to the value review holds rather than replace it.
        ImportEmployeeValue: { merge: true },
        // A person's terms have no id; the panel names their periods and its tab the rest.
        EmployeeEmploymentTerms: { merge: true },
        // An option's id is unique within its field only.
        CustomFieldOption: { keyFields: false },
        // A record field's option id too: two choice fields may each have a `done`.
        FieldOption: { keyFields: false },
        // The access to an area differs from token to token.
        AgentTokenAreaAccess: { keyFields: false },
        // A screen run's page has no id: each visit's page replaces the last one's fields.
        ScreenRunPage: { merge: true },
        // The Tasks list reads only the form summary and whether it is an approval.
        TaskResultForm: { merge: true },
        TaskApproval: { merge: true },
        // A record's id is unique within its record type only.
        RecordRow: { keyFields: ["recordType", "id"] },
        // A saved profile returns its complete grant lists, so a shorter list replaces the cache.
        PermissionProfile: {
          fields: {
            grants: { merge: false },
            codeGrants: { merge: false },
            coreGrants: { merge: false },
          },
        },
      }),
    }),
    dataMasking: true,
  });
}

/**
 * Every connection reads its edges without those whose node was evicted, such as a deleted
 * record, so evicting a record removes it from every cached list without a refetch.
 */
function withLiveEdges(caches: readonly WebModuleCache[], policies: TypePolicies): TypePolicies {
  return {
    ...policies,
    ...Object.fromEntries(
      caches
        .flatMap((cache) => cache.connectionTypes)
        .map((name) => [name, { ...policies[name], fields: { edges: { read: liveEdges } } }]),
    ),
  };
}

const liveEdges: FieldReadFunction<readonly StoreObject[]> = (edges, { canRead, readField }) =>
  edges?.filter((edge) => canRead(readField("node", edge)));

/** Each abstract type with the member types every cache lists for it. */
function possibleTypesOf(caches: readonly WebModuleCache[]): Record<string, string[]> {
  const merged: Record<string, string[]> = {};
  for (const { possibleTypes } of caches) {
    for (const [type, members] of Object.entries(possibleTypes)) {
      merged[type] = [...new Set([...(merged[type] ?? []), ...members])];
    }
  }
  return merged;
}
