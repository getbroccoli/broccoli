import { ApolloClient, ApolloLink, gql, InMemoryCache } from "@apollo/client";
import { delay, of } from "rxjs";
import { expect, it, vi } from "vitest";

import { agentActivityRevision, markRecordsStale, recordListsRevision } from "./liveRecords";
import { readAfterReconnect } from "./readAfterReconnect";

const PANEL = gql(`query Panel { employee(id: "amira") { id jobTitle } }`);
const LIST = gql(`query List { employees { id jobTitle } }`);
const TIME_OFF = gql(`query TimeOff { employee(id: "amira") { id timeOff { id } } }`);
const LOCATIONS = gql(`query Locations { locations { id name } }`);
const COMPANY_CURRENCY = gql(`query CompanyCurrency { company { id currency } }`);
const RECORD_TYPES = gql(`query RecordTypes { recordTypes { recordType } }`);
const TASK_PAGE = gql(`query TaskPage { taskPage(taskId: "task-1") { task { id status } } }`);
const PAGE_RECORD = gql(
  `query PageRecord { recordsByIds(recordType: "employee", ids: ["amira"]) { id recordType title valuesJson access { canUpdate } } }`,
);
const HISTORY = gql(
  `query RecordHistory { recordHistory(recordType: "EMPLOYEE", recordId: "amira") { edges { node { id } } } }`,
);
const AGENT_ACTIVITY = gql(
  `query YourAgentActivity { myAgentActivity(first: 3) { edges { node { id tool } } } }`,
);

it("reads a query on screen again when a record it shows changed, showing the old value meanwhile", async () => {
  const { api, client } = clientAnswering();
  const shown: (string | undefined)[] = [];
  const panel = client.watchQuery({ query: PANEL }).subscribe(({ data }) => {
    shown.push((data as { employee?: { jobTitle: string } } | undefined)?.employee?.jobTitle);
  });
  const locations = client.watchQuery({ query: LOCATIONS }).subscribe(() => undefined);
  await vi.waitFor(() => expect(shown).toContain("Engineer"));
  api.jobTitle = "Lead engineer";

  await markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]);

  await vi.waitFor(() => expect(shown.at(-1)).toBe("Lead engineer"));
  // Nothing between the old value and the new: only the first read showed none while loading.
  expect(shown).toEqual([undefined, "Engineer", "Lead engineer"]);
  expect(api.sent.toSorted()).toEqual(["Locations", "Panel", "Panel"]);
  panel.unsubscribe();
  locations.unsubscribe();
});

it("reads an open query again when a type it names changes, even a record it does not hold", async () => {
  const { api, client } = clientAnswering();
  const open = client
    .watchQuery({ query: LOCATIONS, context: { readAgainOn: ["time_off"] } })
    .subscribe(() => undefined);
  await vi.waitFor(() => expect(api.sent).toEqual(["Locations"]));

  await markRecordsStale(client, [{ type: "task", id: "task-1", operation: "UPDATED" }]);
  expect(api.sent).toEqual(["Locations"]);
  await markRecordsStale(client, [{ type: "time_off", id: "sick-day", operation: "UPDATED" }]);

  expect(api.sent).toEqual(["Locations", "Locations"]);
  open.unsubscribe();
});

it("counts a new revision of the record lists, so grouped lists read their groups again", async () => {
  const { client } = clientAnswering();
  const before = recordListsRevision();

  await markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]);

  expect(recordListsRevision()).toBe(before + 1);
});

it("leaves the record lists alone when an agent calls a tool", async () => {
  const { client } = clientAnswering();
  const lists = recordListsRevision();
  const activity = agentActivityRevision();

  await markRecordsStale(client, [{ type: "agent_activity" }], { everyOpenQuery: false });

  expect(recordListsRevision()).toBe(lists);
  expect(agentActivityRevision()).toBe(activity + 1);
});

it.each(["change", "reconnect"])(
  "keeps agent reads visible to a call arriving during a %s",
  async (event) => {
    const { client } = clientAnswering();
    const card = client.watchQuery({
      query: gql(`query YourAgent { myAgentConnection { id lastAnsweredAt } }`),
    });
    const activity = client.watchQuery({ query: AGENT_ACTIVITY });
    const subscriptions = [card, activity].map((query) => query.subscribe(() => undefined));
    await vi.waitFor(() => {
      expect(card.getCurrentResult().loading).toBe(false);
      expect(activity.getCurrentResult().loading).toBe(false);
    });

    const refresh =
      event === "change"
        ? markRecordsStale(client, [{ type: "employee", operation: "CREATED" }])
        : readAfterReconnect(client);
    // Both readers must wait for these answers before they ask for the new call.
    const pending = [card, activity].map((query) => query.getCurrentResult().loading);
    await refresh;
    for (const subscription of subscriptions) subscription.unsubscribe();
    expect(pending).toEqual([true, true]);
  },
);

it("finishes a refresh when a new grant replaces the open activity list", async () => {
  const { client } = clientAnswering();
  const list = client.watchQuery({ query: AGENT_ACTIVITY });
  const subscription = list.subscribe(() => undefined);
  await vi.waitFor(() => expect(list.getCurrentResult().loading).toBe(false));

  const refresh = markRecordsStale(client, [{ type: "agent_connection" }]);
  subscription.unsubscribe();
  await expect(refresh).resolves.toBeUndefined();
});

it("reads a query once when several parts of the page show it", async () => {
  const { api, client } = clientAnswering();
  const cells = [1, 2, 3].map(() =>
    client.watchQuery({ query: LOCATIONS }).subscribe(() => undefined),
  );
  await vi.waitFor(() => expect(client.readQuery({ query: LOCATIONS })).not.toBeNull());
  api.sent.length = 0;

  await markRecordsStale(client, [{ type: "working_pattern" }]);

  expect(api.sent).toEqual(["Locations"]);
  cells.forEach((cell) => cell.unsubscribe());
});

it("reads a hidden list from the API when shown again, still holding the changed person", async () => {
  const { api, client } = clientAnswering();
  await client.query({ query: LIST });
  api.jobTitle = "Lead engineer";

  await markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]);

  expect(client.readQuery({ query: LIST })).toBeNull();
  const { data } = await client.query({ query: LIST });
  expect(data).toEqual({
    employees: [{ __typename: "Employee", id: "amira", jobTitle: "Lead engineer" }],
  });
  expect(api.sent).toEqual(["List", "List"]);
});

it("reads every query on screen again for a record type the page cannot place", async () => {
  const { api, client } = clientAnswering();
  const locations = client.watchQuery({ query: LOCATIONS }).subscribe(() => undefined);
  await vi.waitFor(() => expect(api.sent).toEqual(["Locations"]));

  await markRecordsStale(client, [{ type: "working_pattern" }]);

  expect(api.sent).toEqual(["Locations", "Locations"]);
  locations.unsubscribe();
});

it.for([
  {
    name: "reads only the company currency and record types for a company currency nudge",
    types: ["company.currency"],
    expected: ["CompanyCurrency", "RecordTypes"],
  },
  {
    name: "reads other open queries when a company currency nudge also names an unplaced record type",
    types: ["company.currency", "working_pattern"],
    expected: ["CompanyCurrency", "Locations", "RecordTypes"],
  },
])("$name", async ({ types, expected }) => {
  const { api, client } = clientAnswering();
  const queries = [COMPANY_CURRENCY, LOCATIONS, RECORD_TYPES];
  const subscriptions = queries.map((query) =>
    client.watchQuery({ query }).subscribe(() => undefined),
  );
  for (const query of queries) {
    await vi.waitFor(() => expect(client.readQuery({ query })).not.toBeNull());
  }
  api.sent.length = 0;

  await markRecordsStale(
    client,
    types.map((type) => ({ type })),
  );

  subscriptions.forEach((subscription) => subscription.unsubscribe());
  expect(api.sent.toSorted()).toEqual(expected);
});

it("reads a hidden list of a type the page cannot place from the API when shown again", async () => {
  const { client } = clientAnswering();
  await client.query({ query: LOCATIONS });

  await markRecordsStale(client, [{ type: "location", id: "london", operation: "UPDATED" }]);

  expect(client.readQuery({ query: LOCATIONS })).toBeNull();
});

it("reads a hidden list held by another record from the API when a record of its type is created", async () => {
  const { client } = clientAnswering();
  await client.query({ query: TIME_OFF });
  await client.query({ query: PANEL });

  await markRecordsStale(client, [{ type: "time_off", id: "sick-day", operation: "CREATED" }]);

  expect(client.readQuery({ query: TIME_OFF })).toBeNull();
  expect(client.readQuery({ query: PANEL })).not.toBeNull();
});

it("reads a hidden page again when its task changes", async () => {
  const { client } = clientAnswering();
  await client.query({ query: TASK_PAGE });
  expect(client.readQuery({ query: TASK_PAGE })).not.toBeNull();

  await markRecordsStale(client, [{ type: "task", id: "task-1", operation: "UPDATED" }]);

  expect(client.readQuery({ query: TASK_PAGE })).toBeNull();
});

it("reads an open record-port row again when its record changes", async () => {
  const { api, client } = clientAnswering();
  const values: unknown[] = [];
  const row = client
    .watchQuery({ query: PAGE_RECORD })
    .subscribe(({ data }) =>
      values.push(
        (data as { recordsByIds?: { valuesJson: unknown }[] } | undefined)?.recordsByIds?.[0]
          ?.valuesJson,
      ),
    );
  await vi.waitFor(() => expect(values).toContainEqual({ jobTitle: "Engineer" }));
  api.jobTitle = "Lead engineer";

  await markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]);

  await vi.waitFor(() => expect(values.at(-1)).toEqual({ jobTitle: "Lead engineer" }));
  row.unsubscribe();
});

it("reads a hidden record-port row again when its record changes", async () => {
  const { client } = clientAnswering();
  await client.query({ query: PAGE_RECORD });
  expect(client.readQuery({ query: PAGE_RECORD })).not.toBeNull();

  await markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]);

  expect(client.readQuery({ query: PAGE_RECORD })).toBeNull();
});

it("reads only what shows an agent's own rows when its call arrives", async () => {
  const { api, client } = clientAnswering();
  const activity = client.watchQuery({ query: AGENT_ACTIVITY }).subscribe(() => undefined);
  const locations = client.watchQuery({ query: LOCATIONS }).subscribe(() => undefined);
  await vi.waitFor(() => expect(client.readQuery({ query: LOCATIONS })).not.toBeNull());
  await vi.waitFor(() => expect(client.readQuery({ query: AGENT_ACTIVITY })).not.toBeNull());
  api.sent.length = 0;

  await markRecordsStale(client, [{ type: "agent_activity", operation: "CREATED" }], {
    everyOpenQuery: false,
  });

  await vi.waitFor(() => expect(api.sent).toEqual(["YourAgentActivity"]));
  activity.unsubscribe();
  locations.unsubscribe();
});

it("reads a hidden record's history again when the record changes", async () => {
  const { client } = clientAnswering();
  await client.query({ query: HISTORY });
  expect(client.readQuery({ query: HISTORY })).not.toBeNull();

  await markRecordsStale(client, [{ type: "employee", id: "amira", operation: "UPDATED" }]);

  expect(client.readQuery({ query: HISTORY })).toBeNull();
});

it("reads a hidden agent activity list again when the agent calls a tool", async () => {
  const { client } = clientAnswering();
  await client.query({ query: AGENT_ACTIVITY });
  expect(client.readQuery({ query: AGENT_ACTIVITY })).not.toBeNull();

  await markRecordsStale(client, [{ type: "agent_activity", operation: "CREATED" }]);

  expect(client.readQuery({ query: AGENT_ACTIVITY })).toBeNull();
});

/** A client whose API answers with Amira's job title and the company currency, counting what it sends. */
function clientAnswering() {
  const api = { jobTitle: "Engineer", sent: [] as string[] };
  const link = new ApolloLink((operation) => {
    api.sent.push(operation.operationName ?? "");
    const timeOff = [{ __typename: "TimeOff", id: "holiday" }];
    const amira = { __typename: "Employee", id: "amira", jobTitle: api.jobTitle, timeOff };
    const locations = [{ __typename: "Location", id: "london", name: "London" }];
    const task = { __typename: "Task", id: "task-1", status: "to_do" };
    const recordsByIds = [
      {
        __typename: "RecordRow",
        id: "amira",
        recordType: "employee",
        title: "Amira",
        valuesJson: { jobTitle: api.jobTitle },
        access: { __typename: "RecordAccess", canUpdate: true },
      },
    ];
    const recordHistory = {
      __typename: "RecordHistoryConnection",
      edges: [{ __typename: "RecordHistoryEdge", node: { __typename: "HistoryLine", id: "1" } }],
      pageInfo: { __typename: "PageInfo", hasNextPage: false, endCursor: null },
    };
    const myAgentActivity = {
      __typename: "AgentActivityConnection",
      edges: [
        {
          __typename: "AgentActivityEdge",
          cursor: "1",
          node: { __typename: "AgentActivity", id: "1", tool: "who_am_i" },
        },
      ],
      pageInfo: { __typename: "PageInfo", hasNextPage: false, endCursor: null },
    };
    // Later, as a real API answers.
    return of({
      data: {
        company: { __typename: "Company", id: "company", currency: "GBP" },
        employee: amira,
        employees: [amira],
        locations,
        recordsByIds,
        recordTypes: [{ __typename: "RecordTypeDescription", recordType: "acme.example.Item" }],
        recordHistory,
        taskPage: { task },
        myAgentConnection: { __typename: "AgentConnection", id: "grant", lastAnsweredAt: null },
        myAgentActivity,
      },
    }).pipe(delay(0));
  });
  const cache = new InMemoryCache({
    possibleTypes: { AnyRecord: ["Employee", "Task", "TimeOff"] },
    typePolicies: { RecordRow: { keyFields: ["recordType", "id"] } },
  });
  return { api, client: new ApolloClient({ link, cache }) };
}
