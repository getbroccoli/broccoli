import { ApolloClient, ApolloLink, gql, InMemoryCache } from "@apollo/client";
import { delay, from, mergeMap, of } from "rxjs";
import { expect, it, vi } from "vitest";

import {
  clearCacheForAccess,
  clearRecordListTotals,
  recordListTotalsReset,
  recordListTotalsSettled,
  settleRecordListTotals,
} from "./accessReset";

const PANEL = gql`
  query Panel {
    employee(id: "amira") {
      id
      jobTitle
    }
  }
`;
const LIST = gql`
  query List {
    employees {
      id
      jobTitle
    }
  }
`;

it("clears cached data for an access reset without cancelling an in-flight query", async () => {
  const { api, client, release } = clientHoldingQuery("List");
  await client.query({ query: PANEL });
  expect(client.cache.extract()).toHaveProperty("Employee:amira");
  const inFlight = client.query({ query: LIST });
  await vi.waitFor(() => expect(api.sent).toEqual(["Panel", "List"]));

  await clearCacheForAccess(client);

  expect(client.cache.extract()).not.toHaveProperty("Employee:amira");
  release();
  await expect(inFlight).resolves.toMatchObject({
    data: { employees: [{ __typename: "Employee", id: "amira", jobTitle: "Engineer" }] },
  });
});

it("reads active watched queries again under new data after an access reset", async () => {
  const { api, client } = clientHoldingQuery("List");
  const shown: (string | undefined)[] = [];
  const panel = client.watchQuery({ query: PANEL }).subscribe(({ data }) => {
    shown.push((data as { employee?: { jobTitle: string } } | undefined)?.employee?.jobTitle);
  });
  await vi.waitFor(() => expect(shown).toContain("Engineer"));
  api.jobTitle = "Lead engineer";

  await clearCacheForAccess(client);

  await vi.waitFor(() => expect(shown.at(-1)).toBe("Lead engineer"));
  panel.unsubscribe();
});

it("keeps totals waiting for the latest overlapping access reset", () => {
  const first = clearRecordListTotals();
  const second = clearRecordListTotals();
  settleRecordListTotals(first);

  expect(first).toBeLessThan(second);
  expect(recordListTotalsSettled()).toBeLessThan(recordListTotalsReset());

  settleRecordListTotals(second);

  expect(recordListTotalsSettled()).toBe(recordListTotalsReset());
});

/** A client whose API holds the named query until released, and counts what it sends. */
function clientHoldingQuery(queryName: string) {
  const api = { jobTitle: "Engineer", sent: [] as string[] };
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = () => resolve();
  });
  const link = new ApolloLink((operation) => {
    api.sent.push(operation.operationName ?? "");
    const amira = { __typename: "Employee", id: "amira", jobTitle: api.jobTitle };
    const answer = () =>
      of({
        data: {
          employee: amira,
          employees: [amira],
        },
      }).pipe(delay(0));
    return operation.operationName === queryName
      ? from(held).pipe(mergeMap(() => answer()))
      : answer();
  });
  return {
    api,
    release,
    client: new ApolloClient({ link, cache: new InMemoryCache() }),
  };
}
