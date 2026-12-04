import { seedJob } from "@broccoli/module-fleet/testing";

import { type Browser, expect, fleetJobs, fleetTest as test } from "#test/support";

test("pages through one day's planned and driving jobs for an admin", async ({ env }) => {
  const { orm, admin, own, other, unassigned } = await fleetJobs(env);
  await seedJob(orm, { reference: "A", date: "2026-12-04", status: "done" });
  await seedJob(orm, { reference: "B", date: "2026-12-05", status: "planned" });
  const filter = [
    { field: "status", inJson: ["planned", "driving"] },
    { field: "date", fromJson: "2026-12-04", toJson: "2026-12-04" },
  ];

  const first = await jobPage(admin.browser, { first: 2, filter });
  expect(first.edges.map(({ node }) => node.id)).toEqual([unassigned, other]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  const second = await jobPage(admin.browser, {
    first: 2,
    filter,
    after: first.pageInfo.endCursor,
  });
  expect(second.edges.map(({ node }) => node.id)).toEqual([own]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

test("pages through jobs in date order with undated jobs last for an admin", async ({ env }) => {
  const { orm, admin, own, other, unassigned } = await fleetJobs(env);
  const undated = await seedJob(orm, { reference: "A", date: null });
  const earlier = await seedJob(orm, { reference: "Z", date: "2026-12-03" });

  const first = await jobPage(admin.browser, { first: 3 });
  expect(first.edges.map(({ node }) => node.id)).toEqual([earlier, unassigned, other]);
  expect(first.pageInfo.hasNextPage).toBe(true);
  const second = await jobPage(admin.browser, { first: 3, after: first.pageInfo.endCursor });
  expect(second.edges.map(({ node }) => node.id)).toEqual([own, undated]);
  expect(second.pageInfo.hasNextPage).toBe(false);
});

test("lists only jobs the signed-in employee drives for isMe", async ({ env }) => {
  const { sam, own } = await fleetJobs(env);

  const response = await sam.browser.graphql(`{
    records(recordType: "acme.fleet.Job", filter: [{field: "driver", isMe: true}]) { edges { node { id } } }
  }`);

  expect(await response.json()).toEqual({ data: { records: { edges: [{ node: { id: own } }] } } });
});

test("accepts a single status as a membership list", async ({ env }) => {
  const { admin, other, unassigned } = await fleetJobs(env);

  const response = await admin.browser.graphql(`{
    records(recordType: "acme.fleet.Job", filter: [{field: "status", inJson: "planned"}]) { edges { node { id } } }
  }`);

  expect(await response.json()).toEqual({
    data: { records: { edges: [{ node: { id: unassigned } }, { node: { id: other } }] } },
  });
});

test("lists jobs whose title contains the search text", async ({ env }) => {
  const { admin, other } = await fleetJobs(env);

  const response = await admin.browser.graphql(`{
    records(recordType: "acme.fleet.Job", titleContains: "j-2") { edges { node { id } } }
  }`);

  expect(await response.json()).toEqual({
    data: { records: { edges: [{ node: { id: other } }] } },
  });
});

test.for([
  {
    arg: 'filter: [{field: "unknown", isEmpty: true}]',
    field: "filter.unknown",
    code: "not_filterable",
  },
  { arg: 'order: {field: "status", direction: ASC}', field: "order.status", code: "not_sortable" },
])("names $field when the requested field is refused", async ({ arg, field, code }, { env }) => {
  const { admin } = await fleetJobs(env);

  const response = await admin.browser.graphql(
    `{ records(recordType: "acme.fleet.Job", ${arg}) { edges { node { id } } } }`,
  );

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      {
        extensions: { code: "INVALID_INPUT", fieldErrors: [{ field, code }] },
      },
    ],
  });
});

async function jobPage(browser: Browser, variables: Record<string, unknown>) {
  const response = await browser.graphql(
    `query($first: Int!, $after: String, $filter: [RecordFieldFilter!]) {
    records(recordType: "acme.fleet.Job", order: {field: "date", direction: ASC}, first: $first, after: $after, filter: $filter) {
      edges { node { id } } pageInfo { endCursor hasNextPage }
    }
  }`,
    variables,
  );
  const body = (await response.json()) as {
    data: {
      records: {
        edges: { node: { id: string } }[];
        pageInfo: { endCursor: string | null; hasNextPage: boolean };
      };
    };
  };
  expect(body).not.toHaveProperty("errors");
  return body.data.records;
}
