import { ApolloClient, ApolloLink, gql, InMemoryCache } from "@apollo/client";
import { delay, Observable, of, throwError } from "rxjs";
import { expect, it, vi } from "vitest";

import { markRecordsStale } from "./liveRecords";

const PANEL = gql`
  query Panel {
    employee(id: "amira") {
      id
      jobTitle
    }
  }
`;
const AGENT_ACTIVITY = gql`
  query YourAgentActivity {
    myAgentActivity(first: 3) {
      edges {
        node {
          id
          tool
        }
      }
    }
  }
`;
const EMPLOYEES_BY = gql`
  query EmployeesBy($filter: EmployeeFilter) {
    employees(filter: $filter) {
      id
      jobTitle
    }
  }
`;
const EMPLOYEES_BY_NAMES = gql`
  query EmployeesBy($filter: EmployeeFilter) {
    employees(filter: $filter) {
      id
      jobTitle
      timeOff {
        id
      }
    }
  }
`;

it("shares one refresh for equivalent queries with reordered nested variables", async () => {
  const { api, client } = clientAnswering();
  const firstShown: (string | undefined)[] = [];
  const secondShown: (string | undefined)[] = [];
  const first = client
    .watchQuery({
      query: EMPLOYEES_BY,
      variables: { filter: { teams: ["eng", "ops"], active: true } },
    })
    .subscribe(({ data }) => firstShown.push(firstJobTitle(data)));
  const second = client
    .watchQuery({
      query: EMPLOYEES_BY,
      variables: { filter: { active: true, teams: ["eng", "ops"] } },
    })
    .subscribe(({ data }) => secondShown.push(firstJobTitle(data)));
  await vi.waitFor(() => expect(secondShown).toContain("Engineer"));
  api.sent.length = 0;
  api.jobTitle = "Lead engineer";

  await markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]);

  await vi.waitFor(() =>
    expect([firstShown.at(-1), secondShown.at(-1)]).toEqual(["Lead engineer", "Lead engineer"]),
  );
  expect(api.sent).toEqual(["EmployeesBy"]);
  first.unsubscribe();
  second.unsubscribe();
});

it("reads distinct filters and selections again when a record changes", async () => {
  const { api, client } = clientAnswering();
  const loaded = [false, false, false];
  const watchers = [
    client
      .watchQuery({ query: EMPLOYEES_BY, variables: { filter: { teams: ["eng", "ops"] } } })
      .subscribe(({ data }) => {
        loaded[0] ||= firstJobTitle(data) !== undefined;
      }),
    client
      .watchQuery({ query: EMPLOYEES_BY, variables: { filter: { teams: ["ops", "eng"] } } })
      .subscribe(({ data }) => {
        loaded[1] ||= firstJobTitle(data) !== undefined;
      }),
    client
      .watchQuery({
        query: EMPLOYEES_BY_NAMES,
        variables: { filter: { teams: ["eng", "ops"] } },
      })
      .subscribe(({ data }) => {
        loaded[2] ||= firstJobTitle(data) !== undefined;
      }),
  ];
  await vi.waitFor(() => expect(loaded).toEqual([true, true, true]));
  api.sent.length = 0;
  api.jobTitle = "Lead engineer";

  await markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]);

  expect(api.sent).toEqual(["EmployeesBy", "EmployeesBy", "EmployeesBy"]);
  watchers.forEach((watcher) => watcher.unsubscribe());
});

it("keeps the activity refresh when the first of two views closes", async () => {
  const { api, client } = clientAnsweringWhenAsked();
  const first = client.watchQuery({ query: AGENT_ACTIVITY }).subscribe(() => undefined);
  const second = client.watchQuery({ query: AGENT_ACTIVITY });
  const subscription = second.subscribe(() => undefined);
  answerPending(api);
  await vi.waitFor(() => expect(second.getCurrentResult().loading).toBe(false));
  api.sent.length = 0;
  api.activities = [{ id: "2", tool: "list_people" }];
  const refresh = markRecordsStale(client, [{ type: "agent_connection" }]);
  first.unsubscribe();
  answerPending(api);
  await refresh;
  expect(api.sent).toEqual(["YourAgentActivity"]);
  expect(second.getCurrentResult().data).toMatchObject({
    myAgentActivity: { edges: [{ node: { id: "2" } }] },
  });
  subscription.unsubscribe();
});

it("leaves activity reads to the page that queues calls during a refresh", async () => {
  const { api, client } = clientAnsweringWhenAsked();
  const activity = client.watchQuery({ query: AGENT_ACTIVITY }).subscribe(() => undefined);
  answerPending(api);
  await vi.waitFor(() => expect(client.readQuery({ query: AGENT_ACTIVITY })).not.toBeNull());
  api.sent.length = 0;
  await markRecordsStale(client, [{ type: "agent_activity", operation: "CREATED" }], {
    everyOpenQuery: false,
    readElsewhere: (name) => name === "YourAgentActivity",
  });
  expect(api.sent).toEqual([]);
  activity.unsubscribe();
});

it("leaves an unrelated query whose first read is in flight alone when an agent's call arrives", async () => {
  const { api, client } = clientAnsweringWhenAsked();
  const activity = client.watchQuery({ query: AGENT_ACTIVITY }).subscribe(() => undefined);
  answerPending(api);
  await vi.waitFor(() => expect(api.sent).toEqual(["YourAgentActivity"]));
  const employees = client
    .watchQuery({ query: EMPLOYEES_BY, variables: { filter: { teams: ["eng"] } } })
    .subscribe(() => undefined);
  await vi.waitFor(() => expect(api.sent).toEqual(["YourAgentActivity", "EmployeesBy"]));
  api.sent.length = 0;

  const marking = markRecordsStale(client, [{ type: "agent_activity", operation: "CREATED" }], {
    everyOpenQuery: false,
  });

  expect(api.sent).toEqual(["YourAgentActivity"]);
  answerPending(api);
  answerPending(api);
  await marking;
  activity.unsubscribe();
  employees.unsubscribe();
});

it("starts a fresh read for each change of a record while an earlier refresh is waiting", async () => {
  const { api, client } = clientAnsweringWhenAsked();
  const shown: (string | undefined)[][] = [[], []];
  const watchers = shown.map((values) =>
    client.watchQuery({ query: PANEL }).subscribe(({ data }) => {
      values.push((data as { employee?: { jobTitle: string } } | undefined)?.employee?.jobTitle);
    }),
  );
  const latest = () => shown.map((values) => values.at(-1));
  answerPending(api);
  await vi.waitFor(() => expect(latest()).toEqual(["Engineer", "Engineer"]));
  api.sent.length = 0;
  api.jobTitle = "First";
  vi.useFakeTimers();
  const first = markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]);
  // Let Apollo notify its watchers while the network response is still pending.
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  expect(api.sent).toEqual(["Panel"]);
  await markRecordsStale(client, [{ type: "agent_activity", operation: "CREATED" }], {
    everyOpenQuery: false,
  });
  expect(api.sent).toEqual(["Panel"]);
  const middle = markRecordsStale(client, [{ type: "task", operation: "CREATED" }]);
  api.jobTitle = "Second";
  const second = markRecordsStale(client, [
    { type: "employee", id: "amira", operation: "UPDATED" },
  ]);
  await vi.waitFor(() => expect(api.sent).toEqual(["Panel", "Panel", "Panel"]));
  answerPending(api);
  answerPending(api);
  answerPending(api);
  await Promise.all([first, middle, second]);
  await vi.waitFor(() => expect(latest()).toEqual(["Second", "Second"]));
  watchers.forEach((watcher) => watcher.unsubscribe());
});

it("shares one failed refresh and reads fresh when the same record type changes again", async () => {
  const { api, client } = clientAnswering();
  const firstShown: (string | undefined)[] = [];
  const secondShown: (string | undefined)[] = [];
  const first = client.watchQuery({ query: PANEL }).subscribe(({ data }) => {
    firstShown.push((data as { employee?: { jobTitle: string } } | undefined)?.employee?.jobTitle);
  });
  const second = client.watchQuery({ query: PANEL }).subscribe(({ data }) => {
    secondShown.push((data as { employee?: { jobTitle: string } } | undefined)?.employee?.jobTitle);
  });
  await vi.waitFor(() => expect(secondShown).toContain("Engineer"));
  api.sent.length = 0;
  api.refused = true;

  await expect(
    markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]),
  ).rejects.toThrow("Refused");

  expect(api.sent).toEqual(["Panel"]);
  expect(client.readQuery({ query: PANEL })).toBeNull();
  api.refused = false;
  api.jobTitle = "Lead engineer";
  await markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]);

  await vi.waitFor(() =>
    expect([firstShown.at(-1), secondShown.at(-1)]).toEqual(["Lead engineer", "Lead engineer"]),
  );
  expect(api.sent).toEqual(["Panel", "Panel"]);
  first.unsubscribe();
  second.unsubscribe();
});

it("does not retry a failed refresh for another record type", async () => {
  const { api, client } = clientAnswering();
  const panel = client.watchQuery({ query: PANEL }).subscribe(() => undefined);
  await vi.waitFor(() => expect(client.readQuery({ query: PANEL })).not.toBeNull());
  api.refused = true;
  await expect(
    markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]),
  ).rejects.toThrow("Refused");
  api.refused = false;
  api.sent.length = 0;

  await markRecordsStale(client, [{ type: "agent_activity", operation: "CREATED" }], {
    everyOpenQuery: false,
  });

  expect(api.sent).toEqual([]);
  panel.unsubscribe();
});

it("leaves an open query that skips the cache alone when a record is created", async () => {
  const { api, client } = clientAnswering();
  const shown: (string | undefined)[] = [];
  const employees = client
    .watchQuery({ query: EMPLOYEES_BY, fetchPolicy: "no-cache" })
    .subscribe(({ data }) => shown.push(firstJobTitle(data)));
  await vi.waitFor(() => expect(shown).toContain("Engineer"));
  api.sent.length = 0;

  await markRecordsStale(client, [{ type: "task", operation: "CREATED" }]);

  expect(api.sent).toEqual([]);
  expect(client.readQuery({ query: EMPLOYEES_BY })).toBeNull();
  employees.unsubscribe();
});

/** A client whose API answers with Amira's current job title, and which counts what it sends. */
function clientAnswering() {
  const api = {
    jobTitle: "Engineer",
    activities: [{ id: "1", tool: "who_am_i" }],
    refused: false,
    sent: [] as string[],
  };
  const link = new ApolloLink((operation) => {
    api.sent.push(operation.operationName ?? "");
    if (api.refused) return throwError(() => new Error("Refused"));
    // Later, as a real API answers.
    return of({ data: answerFor(api) }).pipe(delay(0));
  });
  return { api, client: clientWithLink(link) };
}

/** A client whose API answers each request only when the test asks, keeping reads pending. */
function clientAnsweringWhenAsked() {
  const api = {
    jobTitle: "Engineer",
    activities: [{ id: "1", tool: "who_am_i" }],
    refused: false,
    sent: [] as string[],
    pending: [] as { respond: () => void }[],
  };
  const link = new ApolloLink((operation) => {
    api.sent.push(operation.operationName ?? "");
    if (api.refused) return throwError(() => new Error("Refused"));
    const data = answerFor(api);
    return new Observable<{ data: ReturnType<typeof answerFor> }>((subscriber) => {
      api.pending.push({
        respond: () => {
          subscriber.next({ data });
          subscriber.complete();
        },
      });
    });
  });
  return { api, client: clientWithLink(link) };
}

/** The production connection policy and possible record types. */
function clientWithLink(link: ApolloLink): ApolloClient {
  return new ApolloClient({
    link,
    cache: new InMemoryCache({
      possibleTypes: { AnyRecord: ["Employee", "Task", "TimeOff"] },
      typePolicies: { AgentActivityConnection: { merge: true } },
    }),
    dataMasking: true,
  });
}

/** Answers the oldest request still waiting, with the values the API held when it was sent. */
function answerPending(api: { pending: { respond: () => void }[] }): void {
  const pending = api.pending.shift();
  if (!pending) throw new Error("No request is waiting for an answer");
  pending.respond();
}

/** The data these operations read, as the API holds it now. */
function answerFor(api: { jobTitle: string; activities: { id: string; tool: string }[] }) {
  const amira = {
    __typename: "Employee",
    id: "amira",
    jobTitle: api.jobTitle,
    timeOff: [{ __typename: "TimeOff", id: "holiday" }],
  };
  return {
    employee: amira,
    employees: [amira],
    myAgentActivity: {
      __typename: "AgentActivityConnection",
      edges: api.activities.map(({ id, tool }) => ({
        __typename: "AgentActivityEdge",
        cursor: id,
        node: { __typename: "AgentActivity", id, tool },
      })),
      pageInfo: { __typename: "PageInfo", hasNextPage: false, endCursor: null },
    },
  };
}

/** The first person's job title in a query reading the employees list. */
function firstJobTitle(data: unknown): string | undefined {
  return (data as { employees?: { jobTitle: string }[] } | undefined)?.employees?.[0]?.jobTitle;
}
