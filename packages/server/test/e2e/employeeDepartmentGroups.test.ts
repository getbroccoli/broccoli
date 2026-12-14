import { expect, test } from "#test/support";

test("counts employees by department in name order with no department last", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const sales = await env.seed.department("Sales");
  const design = await env.seed.department("Design");
  await env.seed.employee();
  await env.seed.employee({ departmentId: sales.id });
  await env.seed.employee({ departmentId: design.id });
  await env.seed.employee({ departmentId: design.id });

  const response = await browser.graphql(departmentGroups);

  expect(await response.json()).toEqual({
    data: {
      employeeDepartmentGroups: [
        { department: { id: design.id, name: "Design" }, count: 2 },
        { department: { id: sales.id, name: "Sales" }, count: 1 },
        { department: null, count: 1 },
      ],
    },
  });
});

test("counts only employees matching the search", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const sales = await env.seed.department("Sales");
  await env.seed.employee({ firstName: "Ada", departmentId: sales.id });
  await env.seed.employee({ firstName: "Sam", departmentId: sales.id });
  await env.seed.employee({ firstName: "Ben" });

  const response = await browser.graphql(departmentGroups, { filter: { search: "Ada" } });

  expect(await response.json()).toEqual({
    data: { employeeDepartmentGroups: [{ department: { id: sales.id, name: "Sales" }, count: 1 }] },
  });
});

const departmentGroups = `
  query EmployeeDepartmentGroups($filter: EmployeeFilter) {
    employeeDepartmentGroups(filter: $filter) { department { id name } count }
  }
`;
