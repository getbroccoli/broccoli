import { ApolloClient, ApolloLink, InMemoryCache } from "@apollo/client";
import { of } from "rxjs";
import { expect, it, vi } from "vitest";

import { PageRecordDocument, RecordListRowsDocument } from "@/__generated__/graphql";

import { refreshPage } from "./refreshPage";

it("reloads the page and fetches its record lists and records again", async () => {
  const sent: string[] = [];
  const link = new ApolloLink((operation) => {
    sent.push(operation.operationName ?? "");
    return of({
      data: {
        records: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
        recordsByIds: [],
      },
    });
  });
  const apolloClient = new ApolloClient({ link, cache: new InMemoryCache() });
  const rows = apolloClient.watchQuery({
    query: RecordListRowsDocument,
    variables: { recordType: "acme.example.Asset", fields: [] },
    fetchPolicy: "no-cache",
  });
  const record = apolloClient.watchQuery({
    query: PageRecordDocument,
    variables: { recordType: "acme.example.Asset", ids: ["A-1"] },
    fetchPolicy: "network-only",
  });
  const subscriptions = [rows, record].map((query) => query.subscribe(() => undefined));
  await vi.waitFor(() => expect(sent.toSorted()).toEqual(["PageRecord", "RecordListRows"]));
  const router = { invalidate: vi.fn(() => Promise.resolve()) };

  await refreshPage(router, apolloClient);

  expect(router.invalidate).toHaveBeenCalledOnce();
  expect(sent.toSorted()).toEqual(["PageRecord", "PageRecord", "RecordListRows", "RecordListRows"]);
  for (const subscription of subscriptions) subscription.unsubscribe();
});
