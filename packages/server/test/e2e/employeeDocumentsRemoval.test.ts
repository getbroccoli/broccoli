import { sql } from "@getbroccoli/sdk/db";

import { databaseFor, expect, storedFileIds, test, type TestEnv } from "#test/support";

const RESET_SETUP = `mutation {
  system { resetSetup { setup { step } error { __typename } } }
}`;
const DELETE_EMPLOYEE = `mutation($input: EmployeeDeleteInput!) {
  employees { delete(input: $input) {
    deletedEmployeeId
    error { __typename ... on Error { message } }
  } }
}`;

test("resetting setup deletes every employee with their documents and the documents' bytes", async ({
  env,
}) => {
  const { owner, ana } = await ownerWithAnasContract(env);
  await env.seed.setupStep("done");

  const response = await owner.graphql(RESET_SETUP);

  expect(await response.json()).toEqual({
    data: { system: { resetSetup: { setup: { step: "COMPANY" }, error: null } } },
  });
  const orm = databaseFor(env);
  expect((await orm.execute(sql`select id from employees where id = ${ana}`)).rows).toEqual([]);
  expect((await orm.execute(sql`select id from documents`)).rows).toEqual([]);
  expect(await storedFileIds(orm)).toEqual([]);
});

test("removing an employee who has documents answers a ConflictError in the payload", async ({
  env,
}) => {
  const { owner, ana } = await ownerWithAnasContract(env);

  const response = await owner.graphql(DELETE_EMPLOYEE, { input: { id: ana } });

  expect(await response.json()).toEqual({
    data: {
      employees: {
        delete: {
          deletedEmployeeId: null,
          error: {
            __typename: "ConflictError",
            message: "Delete this employee's documents first.",
          },
        },
      },
    },
  });
});

/** The signed-in owner's browser, and Ana Silva with contract.pdf in her Contract category. */
async function ownerWithAnasContract(env: TestEnv) {
  const { browser: owner } = await env.signInAsOwner();
  const { id: ana } = await env.seed.employee({ firstName: "Ana", lastName: "Silva" });
  const query = new URLSearchParams({
    employeeId: ana,
    category: "contract",
    fileName: "contract.pdf",
  });
  const uploaded = await owner.post(
    `/api/documents?${query.toString()}`,
    Buffer.from("%PDF-1.7\n"),
  );
  expect(uploaded.status).toBe(201);
  return { owner, ana };
}
