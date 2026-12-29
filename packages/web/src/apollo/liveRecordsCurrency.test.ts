import { ApolloClient, ApolloLink, gql, InMemoryCache } from "@apollo/client";
import { from } from "rxjs";
import { expect, it, vi } from "vitest";

import { markRecordsStale } from "./liveRecords";

const COMPANY_CURRENCY = gql(`query CompanyCurrency { company { id currency } }`);
const RECORD_TYPES = gql(`query RecordTypes { recordTypes { recordType fields { currency } } }`);

it("keeps the newest currency and one fresh catalog read per nudge when two currency nudges overlap", async () => {
  const { api, client, release, requests } = clientAnswering();
  const shown: (string | undefined)[] = [];
  const catalogShown: (string | undefined)[] = [];
  const company = client.watchQuery({ query: COMPANY_CURRENCY }).subscribe(({ data }) => {
    shown.push((data as { company?: { currency: string } } | undefined)?.company?.currency);
  });
  const catalog = client.watchQuery({ query: RECORD_TYPES }).subscribe(({ data }) => {
    const types = (data as { recordTypes?: { fields: { currency?: string }[] }[] } | undefined)
      ?.recordTypes;
    catalogShown.push(types?.[0]?.fields[0]?.currency);
  });
  const secondCatalog = client.watchQuery({ query: RECORD_TYPES }).subscribe(() => undefined);
  release("GBP");
  await vi.waitFor(() => expect(shown.at(-1)).toBe("GBP"));
  await vi.waitFor(() => expect(catalogShown.at(-1)).toBe("GBP"));

  const earlierRead = client.query({
    query: RECORD_TYPES,
    fetchPolicy: "network-only",
  });
  await vi.waitFor(() =>
    expect(requests.filter(({ operationName }) => operationName === "RecordTypes")).toHaveLength(1),
  );
  api.currency = "EUR";
  const olderNudge = markRecordsStale(client, [{ type: "company.currency" }]);
  api.currency = "JPY";
  const newerNudge = markRecordsStale(client, [{ type: "company.currency" }]);
  await vi.waitFor(() =>
    expect(
      requests
        .filter(({ operationName }) => operationName === "RecordTypes")
        .map(({ currency }) => currency),
    ).toEqual(expect.arrayContaining(["EUR", "JPY"])),
  );
  const sent = requests.map(({ operationName, currency }) => ({ operationName, currency }));

  release("GBP");
  await earlierRead;
  try {
    release("JPY");
    await newerNudge;
    await vi.waitFor(() => expect(shown.at(-1)).toBe("JPY"));
    await vi.waitFor(() => expect(catalogShown.at(-1)).toBe("JPY"));
  } finally {
    release("EUR");
    await olderNudge;
  }

  expect(shown.at(-1)).toBe("JPY");
  expect(catalogShown.at(-1)).toBe("JPY");
  expect(client.readQuery({ query: COMPANY_CURRENCY })).toMatchObject({
    company: { currency: "JPY" },
  });
  expect(client.readQuery({ query: RECORD_TYPES })).toMatchObject({
    recordTypes: [{ fields: [{ currency: "JPY" }] }],
  });
  company.unsubscribe();
  catalog.unsubscribe();
  secondCatalog.unsubscribe();

  const catalogReads = sent
    .filter(({ operationName }) => operationName === "RecordTypes")
    .map(({ currency }) => currency);
  expect(catalogReads.toSorted()).toEqual(["EUR", "GBP", "JPY"]);
});

function clientAnswering() {
  const api = { currency: "GBP" };
  const requests: { operationName: string | undefined; currency: string; release: () => void }[] =
    [];
  const link = new ApolloLink(({ operationName }) => {
    const { currency } = api;
    const { promise, resolve } = Promise.withResolvers<ApolloLink.Result>();
    requests.push({
      operationName,
      currency,
      release: () =>
        resolve({
          data: {
            company: { __typename: "Company", id: "company", currency },
            recordTypes: [
              {
                __typename: "RecordTypeDescription",
                recordType: "acme.example.Item",
                fields: [{ __typename: "FieldDescriptionInfo", currency }],
              },
            ],
          },
        }),
    });
    return from(promise);
  });
  const release = (currency: string) => {
    for (const request of requests.filter((request) => request.currency === currency)) {
      requests.splice(requests.indexOf(request), 1);
      request.release();
    }
  };
  return { api, client: new ApolloClient({ link, cache: new InMemoryCache() }), release, requests };
}
