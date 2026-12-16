import { ApolloClient, ApolloLink, gql, InMemoryCache } from "@apollo/client";
import { Observable, throwError } from "rxjs";
import { expect, it, vi } from "vitest";

import { readAfterReconnect } from "./readAfterReconnect";

const COMPANY = gql`
  query Company {
    company {
      id
      name
      logoUrl
    }
  }
`;

it("starts a fresh read after a reconnect even while another read of the query is in flight", async () => {
  const { api, client } = clientAnsweringWhenAsked();
  const shown: (string | undefined)[] = [];
  const company = client.watchQuery({ query: COMPANY }).subscribe(({ data }) => {
    shown.push((data as { company?: { name: string } } | undefined)?.company?.name);
  });
  answerPending(api);
  await vi.waitFor(() => expect(shown).toContain("Broccoli"));
  api.company = "Before";
  api.sent.length = 0;
  const earlier = client.query({ query: COMPANY, fetchPolicy: "network-only" });
  api.company = "Acme Corp";

  const reconnecting = readAfterReconnect(client);

  expect(api.sent).toEqual(["Company", "Company"]);
  answerPending(api);
  answerPending(api);
  await Promise.all([earlier, reconnecting]);
  await vi.waitFor(() => expect(shown.at(-1)).toBe("Acme Corp"));
  company.unsubscribe();
});

it("starts a fresh read for a second reconnect while the first is pending", async () => {
  const { api, client } = clientAnsweringWhenAsked();
  const shown: (string | undefined)[] = [];
  const company = client.watchQuery({ query: COMPANY }).subscribe(({ data }) => {
    shown.push((data as { company?: { name: string } } | undefined)?.company?.name);
  });
  answerPending(api);
  await vi.waitFor(() => expect(shown).toContain("Broccoli"));
  api.sent.length = 0;
  api.company = "First";
  const first = readAfterReconnect(client);
  api.company = "Second";
  const second = readAfterReconnect(client);

  expect(api.sent).toEqual(["Company", "Company"]);
  answerPending(api);
  answerPending(api);
  await Promise.all([first, second]);
  await vi.waitFor(() => expect(shown.at(-1)).toBe("Second"));
  company.unsubscribe();
});

/** A client whose API answers each request only when the test asks, keeping reads pending. */
function clientAnsweringWhenAsked() {
  const api = {
    company: "Broccoli",
    refused: false,
    sent: [] as string[],
    pending: [] as { respond: () => void }[],
  };
  const link = new ApolloLink((operation) => {
    api.sent.push(operation.operationName ?? "");
    if (api.refused) return throwError(() => new Error("Refused"));
    const company = { __typename: "Company", id: "company", name: api.company, logoUrl: null };
    return new Observable<{ data: { company: typeof company } }>((subscriber) => {
      api.pending.push({
        respond: () => {
          subscriber.next({ data: { company } });
          subscriber.complete();
        },
      });
    });
  });
  return {
    api,
    client: new ApolloClient({
      link,
      cache: new InMemoryCache(),
      dataMasking: true,
    }),
  };
}

/** Answers the oldest request still waiting, with the values the API held when it was sent. */
function answerPending(api: { pending: { respond: () => void }[] }): void {
  const pending = api.pending.shift();
  if (!pending) throw new Error("No request is waiting for an answer");
  pending.respond();
}
