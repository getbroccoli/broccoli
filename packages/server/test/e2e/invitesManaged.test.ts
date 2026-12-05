import {
  approveReviewedImport,
  copyInvite,
  createBrowser,
  expect,
  INVITE_EMPLOYEES,
  MANAGED_ASSIGNMENT,
  signInAsManagedOwner,
  startManagedEnv,
  test,
  TEST_OWNER,
} from "#test/support";

test("inviting during the demo answers a ConflictError in the payload", async ({ env }) => {
  const { browser } = await env.startDemo();
  const created = await browser.graphql(
    `mutation CreateEmployee($input: EmployeeCreateInput!) {
    employees { create(input: $input) { employee { id } error { __typename } } }
  }`,
    { input: { firstName: "Avery", lastName: "Stone", email: "avery.new@example.com" } },
  );
  const body = (await created.json()) as {
    data: { employees: { create: { employee: { id: string }; error: unknown } } };
  };
  expect(body).not.toHaveProperty("errors");
  expect(body.data.employees.create.error).toBeNull();
  const { id } = body.data.employees.create.employee;

  const response = await browser.graphql(INVITE_EMPLOYEES, {
    input: { employeeIds: [id], delivery: "COPIED_BY_OWNER" },
  });

  expect(await response.json()).toEqual({
    data: { employees: { invite: { invites: null, error: { __typename: "ConflictError" } } } },
  });
});

test("a managed invitee can sign out and sign in again with their password", async () => {
  const { env, accounts } = await startManagedEnv();
  const owner = await signInAsManagedOwner(env, accounts);
  expect(
    await (
      await owner.graphql(
        `mutation { company { update(input: { name: "Acme Corp" }) { error { __typename } } } }`,
      )
    ).json(),
  ).toMatchObject({ data: { company: { update: { error: null } } } });
  expect(await (await approveReviewedImport(owner)).json()).toMatchObject({
    data: { imports: { approve: { error: null } } },
  });
  expect(
    await (
      await owner.graphql(
        'mutation { system { completeSetup(input: { ownerName: { firstName: "Avery", lastName: "Stone" } }) { setup { step } } } }',
      )
    ).json(),
  ).toMatchObject({ data: { system: { completeSetup: { setup: { step: "DONE" } } } } });
  const employee = await env.seed.employee();
  const token = await copyInvite(owner, employee.id);
  const browser = createBrowser(env.url, MANAGED_ASSIGNMENT.publicOrigin);
  expect(
    (await browser.post("/api/auth/invite/accept", { token, password: TEST_OWNER.password }))
      .status,
  ).toBe(200);
  expect((await browser.post("/api/auth/sign-out", {})).status).toBe(200);
  expect(await (await browser.get("/api/auth/get-session")).json()).toBeNull();

  const response = await browser.post("/api/auth/sign-in/email", {
    email: employee.email,
    password: TEST_OWNER.password,
  });

  expect(response.status).toBe(200);
  expect(await (await browser.graphql("query { me { employee { id } } }")).json()).toEqual({
    data: { me: { employee: { id: employee.id } } },
  });
});
