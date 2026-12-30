import { ApolloClient, ApolloLink, InMemoryCache } from "@apollo/client";
import { of } from "rxjs";
import { expect, it } from "vitest";

import { AppPageDocument, PageRecordDocument } from "@/__generated__/graphql";
import { markRecordsStale } from "@/apollo";

import { forgetAppPagesOnRecordChange, forgetRecordReads } from "./cache";

forgetAppPagesOnRecordChange();

const PAGE = {
  __typename: "AppPage",
  id: "/assets/van-1",
  moduleId: "acme.example",
  path: "/assets/:asset",
  specJson: {},
  stateJson: { route: { asset: { id: "asset-1", title: "Van 1" } } },
  trailJson: [],
  opensFirst: null,
};

const recordQuery = {
  query: PageRecordDocument,
  variables: { recordType: "acme.example.Item", ids: ["item-1"], withCreatedBy: false },
};

it("reads a hidden app page again when a record it names changes", async () => {
  const client = await clientWithPage();
  expect(readPage(client)).not.toBeNull();

  await markRecordsStale(client, [
    { type: "acme.example.Asset", id: "asset-1", operation: "UPDATED" },
  ]);

  expect(readPage(client)).toBeNull();
});

it("reads a hidden app page again after a change too large to name its records", async () => {
  const client = await clientWithPage();
  expect(readPage(client)).not.toBeNull();

  await markRecordsStale(client, [{ type: "acme.example.Asset" }]);

  expect(readPage(client)).toBeNull();
});

it("keeps a hidden app page when another record changes", async () => {
  const client = await clientWithPage();
  expect(readPage(client)).not.toBeNull();

  await markRecordsStale(client, [
    { type: "acme.example.Asset", id: "asset-2", operation: "UPDATED" },
  ]);

  expect(readPage(client)).not.toBeNull();
});

it("keeps a hidden app page when the person's agent makes a call", async () => {
  const client = await clientWithPage();
  expect(readPage(client)).not.toBeNull();

  await markRecordsStale(client, [{ type: "agent_activity" }]);

  expect(readPage(client)).not.toBeNull();
});

it("drops a cached record when a save opens another page", async () => {
  const client = await clientWithRecord();
  expect(client.readQuery(recordQuery)?.recordsByIds[0]?.valuesJson).toEqual({ status: "active" });

  forgetRecordReads(client.cache);

  expect(client.readQuery(recordQuery)).toBeNull();
});

it("drops a cached record when one it may link to is deleted", async () => {
  const client = await clientWithRecord();

  await markRecordsStale(client, [{ type: "employee", id: "amira", operation: "DELETED" }]);

  expect(client.readQuery(recordQuery)).toBeNull();
});

/** A client holding the item's row as its answer cached it. */
async function clientWithRecord(): Promise<ApolloClient> {
  const client = new ApolloClient({
    link: new ApolloLink(() =>
      of({
        data: {
          recordsByIds: [
            {
              __typename: "RecordRow",
              id: "item-1",
              recordType: "acme.example.Item",
              title: "ISS-5",
              valuesJson: { status: "active" },
              hiddenFields: [],
              access: {
                __typename: "RecordAccess",
                canUpdate: true,
                canDelete: false,
                editableFields: ["status"],
              },
            },
          ],
        },
      }),
    ),
    cache: new InMemoryCache({ possibleTypes: { AnyRecord: ["Employee"] } }),
  });
  await client.query({ ...recordQuery });
  return client;
}

/** A client holding the asset's page as its answer cached it. */
async function clientWithPage(): Promise<ApolloClient> {
  const client = new ApolloClient({
    link: new ApolloLink(() => of({ data: { appPage: PAGE } })),
    cache: new InMemoryCache({ possibleTypes: { AnyRecord: ["Employee"] } }),
  });
  await client.query({ query: AppPageDocument, variables: { path: "/assets/van-1" } });
  return client;
}

function readPage(client: ApolloClient) {
  return client.readQuery({
    query: AppPageDocument,
    variables: { path: "/assets/van-1" },
  });
}
