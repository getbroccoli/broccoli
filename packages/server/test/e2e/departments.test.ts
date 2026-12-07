import { expect, test } from "#test/support";

test("creates a department and assigns a person to it through the API", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  const created = await browser.graphql(`mutation CreateDepartment {
    employees { createDepartment(input: { name: "Engineering" }) {
      department { id name }
      error { __typename ... on Error { message } }
    } }
  }`);
  const body = (await created.json()) as {
    data: {
      employees: {
        createDepartment: { department: { id: string; name: string }; error: null };
      };
    };
  };
  expect(body).not.toHaveProperty("errors");
  expect(body.data.employees.createDepartment.error).toBeNull();
  const department = body.data.employees.createDepartment.department;
  expect(department.name).toBe("Engineering");

  await env.seed.employee({ departmentId: department.id });

  const listed = await browser.graphql(`query Departments { departments { id name peopleCount } }`);
  expect(await listed.json()).toEqual({
    data: { departments: [{ ...department, peopleCount: 1 }] },
  });

  const renamed = await browser.graphql(
    `mutation RenameDepartment($input: DepartmentUpdateInput!) {
      employees { updateDepartment(input: $input) {
        department { id name }
        error { __typename ... on Error { message } }
      } }
    }`,
    { input: { id: department.id, name: "Engineering & Platform" } },
  );
  expect(await renamed.json()).toEqual({
    data: {
      employees: {
        updateDepartment: {
          department: { id: department.id, name: "Engineering & Platform" },
          error: null,
        },
      },
    },
  });

  const createdEmpty = await browser.graphql(`mutation CreateEmptyDepartment {
    employees { createDepartment(input: { name: "Operations" }) {
      department { id }
      error { __typename ... on Error { message } }
    } }
  }`);
  const emptyBody = (await createdEmpty.json()) as {
    data: { employees: { createDepartment: { department: { id: string }; error: null } } };
  };
  expect(emptyBody).not.toHaveProperty("errors");
  expect(emptyBody.data.employees.createDepartment.error).toBeNull();

  const deleted = await browser.graphql(
    `mutation DeleteDepartment($input: DepartmentDeleteInput!) {
      employees { deleteDepartment(input: $input) {
        deletedDepartmentId
        error { __typename ... on Error { message } }
      } }
    }`,
    { input: { id: emptyBody.data.employees.createDepartment.department.id } },
  );
  expect(await deleted.json()).toEqual({
    data: {
      employees: {
        deleteDepartment: {
          deletedDepartmentId: emptyBody.data.employees.createDepartment.department.id,
          error: null,
        },
      },
    },
  });
});
