import { ApolloClient, ApolloLink, InMemoryCache } from "@apollo/client";
import { of } from "rxjs";
import { expect, it } from "vitest";

import { AppPageDocument } from "@/__generated__/graphql";
import { markRecordsStale } from "@/apollo";

import "./cache";

const PAGE = {
  __typename: "AppPage",
  id: "/assets/van-1",
  moduleId: "acme.example",
  path: "/assets/:asset",
  specJson: {},
  stateJson: { route: { asset: { id: "asset-1", title: "Van 1" } } },
  trailJson: [],
};

it("reads a hidden app page again when a record it names changes", async () => {
  const client = await clientWithPage();
  expect(readPage(client)).not.toBeNull();

  await markRecordsStale(client, [
    { type: "acme.example.Asset", id: "asset-1", operation: "UPDATED" },
  ]);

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
