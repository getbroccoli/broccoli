import { addDays, todayInUtc } from "@getbroccoli/sdk/dates";

import { expect, test } from "#test/support";

const orgChartQuery = `
  query OrgChartPeople {
    employees(first: 10000) {
      edges { node { id firstName lastName jobTitle managerId location { id name } avatarUrl } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

test("returns a future starter under their manager for the org chart", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const manager = await env.seed.employee();
  const starter = await env.seed.employee({ startDate: addDays(todayInUtc(), 30) });
  const updated = await browser.graphql(
    `mutation UpdateEmployee($input: EmployeeUpdateInput!) {
      employees { update(input: $input) {
        employee { id }
        error { __typename ... on Error { message } }
      } }
    }`,
    { input: { id: starter.id, managerId: manager.id } },
  );
  expect(await updated.json()).toEqual({
    data: { employees: { update: { employee: { id: starter.id }, error: null } } },
  });

  const response = await browser.graphql(orgChartQuery);
  const body = (await response.json()) as {
    data: { employees: { edges: { node: { id: string; managerId: string | null } }[] } };
  };

  expect(response.status).toBe(200);
  expect(body).not.toHaveProperty("errors");
  const starterEdge = body.data.employees.edges.find(({ node }) => node.id === starter.id);
  expect(starterEdge?.node.managerId).toBe(manager.id);
});

test("refuses the org chart query without a session", async ({ env }) => {
  await env.signInAsOwner();

  const response = await env.browser().graphql(orgChartQuery);

  expect(await response.json()).toMatchObject({
    errors: [{ extensions: { code: "UNAUTHENTICATED" } }],
  });
});
