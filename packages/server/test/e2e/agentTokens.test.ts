import {
  type Browser,
  callMcpTool,
  expect,
  RESEND_CHOICE,
  SAVE_MAIL_SETTINGS,
  setUpRequests,
  startMailTestEnv,
  test,
  TEST_OWNER,
  type TestEnv,
  toolResultOf,
} from "#test/support";

const CREATE_AGENT_TOKEN = `mutation Create($input: CreateAgentTokenInput!) {
  mcpAgents {
    createAgentToken(input: $input) {
      agentToken { id name areas { id access } expired }
      secret
      error { __typename ... on InvalidInputError { fields { field code } } }
    }
  }
}`;

const REVOKE_AGENT_TOKEN = `mutation Revoke($id: ID!) {
  mcpAgents {
    revokeAgentToken(id: $id) { agentToken { id } error { __typename } }
  }
}`;

const TIME_OFF = [{ id: "timeOff", access: "READ_AND_WRITE" as const }];

test("a person creates a token and their agent calls Broccoli with it", async ({ env }) => {
  const sam = await signInSam(env);

  const { agentToken, secret } = await createToken(sam.browser);
  const balance = await callMcpTool(env, secret, "my_leave_balance");

  expect(agentToken).toEqual({
    id: expect.any(String) as unknown,
    name: "Factory",
    areas: TIME_OFF,
    expired: false,
  });
  expect(balance.status).toBe(200);
  expect(await balance.json()).toMatchObject({
    result: { structuredContent: { types: expect.any(Array) as unknown } },
  });
});

test("a token is refused a tool outside its areas", async ({ env }) => {
  const sam = await signInSam(env);
  const { secret } = await createToken(sam.browser);

  const response = await callMcpTool(env, secret, "find_people", { search: "Sam" });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({
    error: "insufficient_scope",
    error_description: "This token does not reach employees.",
  });
});

test("one token writes in one area and is refused a write in its read-only area", async ({
  env,
}) => {
  const { amira, input } = await setUpRequests(env);
  const { secret } = await createToken(amira.browser, [
    { id: "timeOff", access: "READ_AND_WRITE" },
    { id: "moduleOptions", access: "READ_ONLY" },
  ]);

  const leave = await callMcpTool(env, secret, "request_leave", {
    timeOffTypeId: input.timeOffTypeId,
    startDate: input.startDate,
    endDate: input.endDate,
    halfDays: input.halfDays,
    expectedDays: 2.5,
  });
  const options = await callMcpTool(env, secret, "update_module_options");

  expect(leave.status).toBe(200);
  expect(await toolResultOf(leave)).not.toHaveProperty("isError");
  expect(options.status).toBe(403);
  expect(options.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
});

test("a token revoked between two calls is refused on the second", async ({ env }) => {
  const sam = await signInSam(env);
  const { agentToken, secret } = await createToken(sam.browser);
  expect((await callMcpTool(env, secret, "who_am_i")).status).toBe(200);

  const revoked = await sam.browser.graphql(REVOKE_AGENT_TOKEN, { id: agentToken.id });

  expect(await revoked.json()).toEqual({
    data: { mcpAgents: { revokeAgentToken: { agentToken: { id: agentToken.id }, error: null } } },
  });
  expect((await callMcpTool(env, secret, "who_am_i")).status).toBe(401);
});

test("a deleted person's token is refused", async ({ env }) => {
  const sam = await signInSam(env);
  const { secret } = await createToken(sam.browser);

  const removed = await sam.owner.graphql(
    `mutation Delete($input: EmployeeDeleteInput!) {
      employees { delete(input: $input) { deletedEmployeeId error { __typename } } }
    }`,
    { input: { id: sam.employeeId } },
  );

  expect(await removed.json()).toMatchObject({
    data: { employees: { delete: { deletedEmployeeId: sam.employeeId, error: null } } },
  });
  expect((await callMcpTool(env, secret, "who_am_i")).status).toBe(401);
});

test("a password reset revokes the person's tokens", async () => {
  const { env, owner, resend } = await startMailTestEnv();
  await owner.graphql(SAVE_MAIL_SETTINGS, { input: RESEND_CHOICE });
  const { secret } = await createToken(owner);
  const reset = env.browser();
  await reset.post("/api/auth/request-password-reset", { email: TEST_OWNER.email });
  await expect.poll(() => resend.emails.length, { timeout: 15_000 }).toBe(1);
  const link = new URL(resend.emails[0]!.body.text.match(/https?:\/\/\S+/)![0]);

  const done = await reset.post("/api/auth/reset-password", {
    newPassword: "a new correct horse battery staple",
    token: link.hash.slice(1),
  });

  expect(done.status).toBe(200);
  expect((await callMcpTool(env, secret, "who_am_i")).status).toBe(401);
});

test("a token cannot create another token through GraphQL", async ({ env }) => {
  const sam = await signInSam(env);
  const { secret } = await createToken(sam.browser);

  const response = await fetch(`${env.url}/api/graphql`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify({
      query: CREATE_AGENT_TOKEN,
      variables: { input: { name: "Escalated", areas: TIME_OFF } },
    }),
  });

  expect(await response.json()).toMatchObject({
    errors: [{ extensions: { code: "UNAUTHENTICATED" } }],
  });
});

test("a token is refused by the sign-in routes", async ({ env }) => {
  const sam = await signInSam(env);
  const { secret } = await createToken(sam.browser);

  const response = await fetch(`${env.url}/api/auth/get-session`, {
    headers: { authorization: `Bearer ${secret}` },
  });

  expect(response.status).toBe(401);
});

test("the areas name the time off module for people, with a choice of access", async ({ env }) => {
  const sam = await signInSam(env);

  const response = await sam.browser.graphql(
    `{ agentTokenOptions { areas { id name accessChoices } } }`,
  );

  const { data } = (await response.json()) as {
    data: { agentTokenOptions: { areas: unknown[] } };
  };
  expect(data.agentTokenOptions.areas).toContainEqual({
    id: "timeOff",
    name: "Time off",
    accessChoices: ["READ_ONLY", "READ_AND_WRITE"],
  });
});

/** Sam, an employee who signed in with a password, and the owner's browser. */
async function signInSam(env: TestEnv) {
  const { browser: owner } = await env.signInAsOwner();
  const credentials = { email: "sam@example.com", password: TEST_OWNER.password };
  const user = await env.seed.user(credentials);
  const employee = await env.seed.employee({ firstName: "Sam", userId: user.id });
  const { browser } = await env.signIn(credentials);
  return { owner, browser, employeeId: employee.id };
}

async function createToken(
  browser: Browser,
  areas: { id: string; access: "READ_ONLY" | "READ_AND_WRITE" }[] = TIME_OFF,
): Promise<{ agentToken: { id: string }; secret: string }> {
  const response = await browser.graphql(CREATE_AGENT_TOKEN, {
    input: { name: "Factory", areas },
  });
  const { data } = (await response.json()) as {
    data: {
      mcpAgents: { createAgentToken: { agentToken: { id: string }; secret: string; error: null } };
    };
  };
  expect(data.mcpAgents.createAgentToken.error).toBeNull();
  return data.mcpAgents.createAgentToken;
}
