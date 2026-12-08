import { ApolloClient, ApolloLink, InMemoryCache } from "@apollo/client";
import { of } from "rxjs";
import { expect, it, vi } from "vitest";

import { RecordListRowsDocument } from "@/__generated__/graphql";

import { refreshPage } from "./refreshPage";

it("reloads the page and fetches its record lists again, though they skip the cache", async () => {
  const sent: string[] = [];
  const link = new ApolloLink((operation) => {
    sent.push(operation.operationName ?? "");
    return of({
      data: { records: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } } },
    });
  });
  const apolloClient = new ApolloClient({ link, cache: new InMemoryCache() });
  const rows = apolloClient.watchQuery({
    query: RecordListRowsDocument,
    variables: { recordType: "acme.example.Asset", fields: [] },
    fetchPolicy: "no-cache",
  });
  const subscription = rows.subscribe(() => undefined);
  await vi.waitFor(() => expect(sent).toEqual(["RecordListRows"]));
  const router = { invalidate: vi.fn(() => Promise.resolve()) };

  await refreshPage(router, apolloClient);

  expect(router.invalidate).toHaveBeenCalledOnce();
  expect(sent).toEqual(["RecordListRows", "RecordListRows"]);
  subscription.unsubscribe();
});
