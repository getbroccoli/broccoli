// @module-tag slow
import { randomUUID } from "node:crypto";
import {
  expect,
  preparedSandboxTest,
  sandboxAgentTest,
  sandboxGraphql,
  sandboxHost,
  sandboxSignIn,
  signSandboxTicket,
  TEST_OWNER,
} from "#test/support";

const error = "error { __typename ... on Error { message } }";
const unavailable = { __typename: "UnavailableError", message: "Sandboxes run only on live." };

preparedSandboxTest(
  "a sandbox owner gets the live-only refusal for a revert",
  async ({ live, prepared }) => {
    const host = await sandboxHost(live, prepared);
    const ticket = signSandboxTicket(
      { ...prepared, userId: live.owner.user!.userId },
      host.sandboxKey,
      new Date(),
    );
    const signedIn = await sandboxSignIn(host.url, ticket);
    expect(signedIn.status).toBe(303);
    const cookie = signedIn.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    expect(await sandboxGraphql(host.url, revertPreview(randomUUID()), cookie)).toMatchObject({
      errors: [{ message: unavailable.message, extensions: { code: "UNAVAILABLE" } }],
    });
    expect(await sandboxGraphql(host.url, revertRelease(randomUUID()), cookie)).toEqual({
      data: { sandboxes: { result: { error: unavailable } } },
    });
  },
);

sandboxAgentTest("a revert requires an owner session on live", async ({ env, slotAgent }) => {
  const id = randomUUID();
  const credentials = { email: "admin@example.com", password: TEST_OWNER.password };
  await env.seed.user({ ...credentials, permissionProfiles: ["ADMIN"] });
  const admin = await env.signIn(credentials);
  for (const [browser, code] of [
    [env.browser(), "UNAUTHENTICATED"],
    [admin.browser, "FORBIDDEN"],
  ] as const) {
    for (const document of [revertPreview(id), revertRelease(id)]) {
      expect(await (await browser.graphql(document)).json()).toMatchObject({
        errors: [{ extensions: { code } }],
      });
    }
  }
  const colleague = await env.seed.employee();
  expect(
    (await slotAgent.browser.post("/api/auth/act-as", { employeeId: colleague.id })).status,
  ).toBe(200);
  for (const query of [revertPreview(id), revertRelease(id)]) {
    expect(await (await slotAgent.browser.graphql(query)).json()).toMatchObject({
      errors: [{ extensions: { code: "FORBIDDEN" } }],
    });
    const bearer = await fetch(new URL("/api/graphql", env.url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${slotAgent.accessToken}`,
      },
      body: JSON.stringify({ query }),
    });
    expect(bearer.status).toBe(401);
    expect(await bearer.json()).toMatchObject({
      errors: [{ extensions: { code: "UNAUTHENTICATED" } }],
    });
  }
});

function revertPreview(id: string) {
  return `{ sandboxes { revertPreview(releaseId: ${JSON.stringify(id)}) { evidence } } }`;
}

function revertRelease(id: string) {
  const input = `releaseId: ${JSON.stringify(id)}, evidence: "0", acknowledged: true`;
  return `mutation { sandboxes { result: revertRelease(input: {${input}}) { ${error} } } }`;
}
