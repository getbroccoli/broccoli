import {
  type Browser,
  callMcpTool,
  expect,
  RESEND_CHOICE,
  SAVE_MAIL_SETTINGS,
  startMailTestEnv,
  test,
  TEST_OWNER,
  type TestEnv,
} from "#test/support";

const CREATE_AGENT_TOKEN = `mutation Create($input: CreateAgentTokenInput!) {
  mcpAgents {
    createAgentToken(input: $input) {
      agentToken { id name modules access expired }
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

test("a person creates a token and their agent calls Broccoli with it", async ({ env }) => {
  const sam = await signInSam(env);

  const { agentToken, secret } = await createToken(sam.browser, { modules: ["timeOff"] });
  const balance = await callMcpTool(env, secret, "my_leave_balance");

  expect(agentToken).toEqual({
    id: expect.any(String) as unknown,
    name: "Factory",
    modules: ["timeOff"],
    access: "READ_AND_WRITE",
    expired: false,
  });
  expect(balance.status).toBe(200);
  expect(await balance.json()).toMatchObject({
    result: { structuredContent: { types: expect.any(Array) as unknown } },
  });
});

test("a token is refused a tool outside its areas", async ({ env }) => {
  const sam = await signInSam(env);
  const { secret } = await createToken(sam.browser, { modules: ["timeOff"] });

  const response = await callMcpTool(env, secret, "find_people", { search: "Sam" });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({
    error: "insufficient_scope",
    error_description: "This token does not reach employees.",
  });
});

test("a read-only token is refused a write tool", async ({ env }) => {
  const sam = await signInSam(env);
  const { secret } = await createToken(sam.browser, {
    modules: ["timeOff"],
    access: "READ_ONLY",
  });

  const response = await callMcpTool(env, secret, "request_leave");

  expect(response.status).toBe(403);
  expect(response.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
});

test("a token revoked between two calls is refused on the second", async ({ env }) => {
  const sam = await signInSam(env);
  const { agentToken, secret } = await createToken(sam.browser, { modules: ["timeOff"] });
  expect((await callMcpTool(env, secret, "who_am_i")).status).toBe(200);

  const revoked = await sam.browser.graphql(REVOKE_AGENT_TOKEN, { id: agentToken.id });

  expect(await revoked.json()).toEqual({
    data: { mcpAgents: { revokeAgentToken: { agentToken: { id: agentToken.id }, error: null } } },
  });
  expect((await callMcpTool(env, secret, "who_am_i")).status).toBe(401);
});

test("a deleted person's token is refused", async ({ env }) => {
  const sam = await signInSam(env);
  const { secret } = await createToken(sam.browser, { modules: ["timeOff"] });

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
  const { secret } = await createToken(owner, { modules: ["timeOff"] });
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
  const { secret } = await createToken(sam.browser, { modules: ["timeOff"] });

  const response = await fetch(`${env.url}/api/graphql`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify({
      query: CREATE_AGENT_TOKEN,
      variables: { input: { name: "Escalated", modules: ["timeOff"], access: "READ_AND_WRITE" } },
    }),
  });

  expect(await response.json()).toMatchObject({
    errors: [{ extensions: { code: "UNAUTHENTICATED" } }],
  });
});

test("a token is refused by the sign-in routes", async ({ env }) => {
  const sam = await signInSam(env);
  const { secret } = await createToken(sam.browser, { modules: ["timeOff"] });

  const response = await fetch(`${env.url}/api/auth/get-session`, {
    headers: { authorization: `Bearer ${secret}` },
  });

  expect(response.status).toBe(401);
});

test("the areas name the time off module for people", async ({ env }) => {
  const sam = await signInSam(env);

  const response = await sam.browser.graphql(`{ agentTokenOptions { areas { id name } } }`);

  const { data } = (await response.json()) as {
    data: { agentTokenOptions: { areas: { id: string; name: string }[] } };
  };
  expect(data.agentTokenOptions.areas).toContainEqual({ id: "timeOff", name: "Time off" });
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
  input: { modules: string[]; access?: "READ_ONLY" | "READ_AND_WRITE" },
): Promise<{ agentToken: { id: string }; secret: string }> {
  const response = await browser.graphql(CREATE_AGENT_TOKEN, {
    input: { name: "Factory", access: "READ_AND_WRITE", ...input },
  });
  const { data } = (await response.json()) as {
    data: {
      mcpAgents: { createAgentToken: { agentToken: { id: string }; secret: string; error: null } };
    };
  };
  expect(data.mcpAgents.createAgentToken.error).toBeNull();
  return data.mcpAgents.createAgentToken;
}
