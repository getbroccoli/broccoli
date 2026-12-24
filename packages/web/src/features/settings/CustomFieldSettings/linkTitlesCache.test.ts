import { buildSchema, executeSync } from "graphql";
import { expect, it } from "vitest";

import { ShownLinkRecordsDocument, type ShownLinkRecordsQuery } from "@/__generated__/graphql";
import { createApolloClient } from "@/apollo";

const schema = buildSchema(`
  type Query { records(recordType: ID!, first: Int): RecordRowConnection! }
  type RecordRowConnection { edges: [RecordRowEdge!]! }
  type RecordRowEdge { node: RecordRow! }
  type RecordRow { recordType: ID! id: ID! title: String! }
`);

it("keeps the records a rule offers, as the server answers them", () => {
  const { cache } = createApolloClient({ onUnauthenticated: () => {}, moduleCaches: [] });
  const variables = { recordType: "inventory.Category" };
  const node = { ...variables, id: "category-1", title: "Office equipment" };
  const document = cache.transformDocument(ShownLinkRecordsDocument);
  const answer = executeSync({
    schema,
    document,
    variableValues: variables,
    rootValue: { records: { edges: [{ node }] } },
  });

  // eslint-disable-next-line no-restricted-properties -- Seed the cache as if the query had returned.
  cache.writeQuery({
    query: ShownLinkRecordsDocument,
    variables,
    data: answer.data as ShownLinkRecordsQuery,
  });

  expect(
    cache.readQuery({ query: ShownLinkRecordsDocument, variables })?.records.edges,
  ).toMatchObject([{ node: { title: "Office equipment" } }]);
});
