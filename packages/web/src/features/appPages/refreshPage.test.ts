import { ApolloClient, ApolloLink, gql, InMemoryCache } from "@apollo/client";
import { of, throwError } from "rxjs";
import { expect, it, vi } from "vitest";

import {
  PageRecordDocument,
  RecordHistoryDocument,
  RecordListRowsDocument,
} from "@/__generated__/graphql";

import { refreshPage } from "./refreshPage";

it("reloads the page and fetches its record lists, records and history again, skipped ones aside", async () => {
  const sent: string[] = [];
  const link = new ApolloLink((operation) => {
    sent.push(operation.operationName ?? "");
    // As the server refuses a record type that is no record type.
    if (operation.variables.recordType === "") return of({ errors: [{ message: "Forbidden" }] });
    return of({
      data: {
        records: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
        recordsByIds: [],
        recordHistory: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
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
  const history = apolloClient.watchQuery({
    query: RecordHistoryDocument,
    variables: { recordType: "acme.example.Asset", recordId: "A-1" },
    fetchPolicy: "network-only",
  });
  // A button that checks no record leaves its query skipped, with placeholder variables.
  const skipped = apolloClient.watchQuery({
    query: PageRecordDocument,
    variables: { recordType: "", ids: [] },
    fetchPolicy: "standby",
  });
  const subscriptions = [rows, record, history, skipped].map((query) =>
    query.subscribe(() => undefined),
  );
  await vi.waitFor(() =>
    expect(sent.toSorted()).toEqual(["PageRecord", "RecordHistory", "RecordListRows"]),
  );
  const router = { invalidate: vi.fn(() => Promise.resolve()), navigate: vi.fn() };

  await refreshPage(router, apolloClient, "acme.example/asset/A-1");

  expect(router.invalidate).toHaveBeenCalledOnce();
  expect(sent.toSorted()).toEqual([
    "PageRecord",
    "PageRecord",
    "RecordHistory",
    "RecordHistory",
    "RecordListRows",
    "RecordListRows",
  ]);
  for (const subscription of subscriptions) subscription.unsubscribe();
});

it("reads open attachments again after a page action", async () => {
  const sent: string[] = [];
  const apolloClient = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink((operation) => {
      sent.push(operation.operationName ?? "");
      return of({ data: { recordAttachments: { canChange: false } } });
    }),
  });
  const attachments = apolloClient.watchQuery({
    query: gql`
      query RecordAttachments($recordType: String!, $recordId: ID!) {
        recordAttachments(recordType: $recordType, recordId: $recordId) {
          canChange
        }
      }
    `,
    variables: { recordType: "acme.example.Item", recordId: "I-1" },
    fetchPolicy: "network-only",
  });
  const subscription = attachments.subscribe(() => undefined);
  try {
    await vi.waitFor(() => expect(sent).toEqual(["RecordAttachments"]));
    sent.length = 0;

    await refreshPage(
      { invalidate: () => Promise.resolve(), navigate: () => Promise.resolve() },
      apolloClient,
      "/items/I-1",
    );

    expect(sent).toContain("RecordAttachments");
  } finally {
    subscription.unsubscribe();
  }
});

it("opens the page above when the call put the page's record out of the viewer's reach", async () => {
  const link = new ApolloLink(() => of({ data: { appPage: null } }));
  const apolloClient = new ApolloClient({ link, cache: new InMemoryCache() });
  const router = {
    invalidate: vi.fn(() => Promise.resolve()),
    navigate: vi.fn(() => Promise.resolve()),
  };

  await refreshPage(router, apolloClient, "/inventory/assets/A-1", "/inventory");

  expect(router.navigate).toHaveBeenCalledExactlyOnceWith({ href: "/inventory", replace: true });
  expect(router.invalidate).not.toHaveBeenCalled();
});

it("still reads the page again when the check for the page's record fails", async () => {
  const link = new ApolloLink(() => throwError(() => new Error("offline")));
  const apolloClient = new ApolloClient({ link, cache: new InMemoryCache() });
  const router = {
    invalidate: vi.fn(() => Promise.resolve()),
    navigate: vi.fn(() => Promise.resolve()),
  };

  await refreshPage(router, apolloClient, "/inventory/assets/A-1", "/inventory");

  expect(router.navigate).not.toHaveBeenCalled();
  expect(router.invalidate).toHaveBeenCalledOnce();
});
