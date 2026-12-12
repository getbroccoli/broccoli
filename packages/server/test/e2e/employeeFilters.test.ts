import { expect, test } from "#test/support";

test("sets a department and filters employees by it through the API", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const department = await env.seed.department("Engineering");
  const emily = await env.seed.employee({ firstName: "Emily" });
  await env.seed.employee({ firstName: "Sam" });

  const updated = await browser.graphql(
    `
    mutation UpdateEmployee($input: EmployeeUpdateInput!) {
      employees { update(input: $input) {
        employee { id }
        error { __typename ... on Error { message } }
      } }
    }
  `,
    { input: { id: emily.id, departmentId: department.id } },
  );
  const updateBody = (await updated.json()) as {
    data: { employees: { update: { employee: { id: string } | null; error: unknown } } };
  };
  expect(updated.status).toBe(200);
  expect(updateBody).not.toHaveProperty("errors");
  expect(updateBody.data.employees.update.error).toBeNull();

  const response = await browser.graphql(
    `
    query EmployeesByDepartment($departmentId: JSON!) {
      employees(filter: { fields: [{ field: "department", equalsJson: $departmentId }] }) {
        edges { node { id department { id name } } }
      }
    }
  `,
    { departmentId: department.id },
  );
  const page = (await response.json()) as {
    data: {
      employees: {
        edges: { node: { id: string; department: { id: string; name: string } | null } }[];
      };
    };
  };

  expect(response.status).toBe(200);
  expect(page).not.toHaveProperty("errors");
  expect(page.data.employees.edges.map((edge) => edge.node)).toEqual([
    { id: emily.id, department: { id: department.id, name: "Engineering" } },
  ]);
});

test("returns an invalid-input error for a refused employee filter", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  const response = await browser.graphql(`query EmployeesByInvalidField {
    employees(filter: { fields: [{ field: "startDate", contains: "2026" }] }) {
      edges { node { id } }
    }
  }`);

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      {
        message: "The input is invalid.",
        path: ["employees"],
        extensions: {
          code: "INVALID_INPUT",
          fieldErrors: [{ field: "filter.startDate", code: "invalid" }],
        },
      },
    ],
  });
});
