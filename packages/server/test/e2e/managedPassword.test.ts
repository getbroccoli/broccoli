// @module-tag slow
import { onTestFinished } from "vitest";

import {
  createBrowser,
  expect,
  MANAGED_ASSIGNMENT,
  managedTicketClaims,
  postManagedTicket,
  sessionCookieOf,
  signInAsManagedOwner,
  startFakeMailRelay,
  startManagedEnv,
  startManagedSignIn,
  test,
} from "#test/support";

test("a managed owner sets their first password from an emailed reset link and signs in with it", async () => {
  const relay = await startFakeMailRelay();
  onTestFinished(() => relay.stop());
  const { env, accounts } = await startManagedEnv({ mailRelayUrl: relay.url });
  const owner = await signInAsManagedOwner(env, accounts);
  const email = "owner@example.com";
  const newPassword = "a new correct horse battery staple";

  const before = await owner.graphql("{ me { email hasPassword } }");
  expect(await before.json()).toEqual({
    data: { me: { email, hasPassword: false } },
  });

  const requested = await owner.post("/api/auth/request-password-reset", { email });
  expect(requested.status).toBe(200);
  expect(await requested.json()).toMatchObject({ status: true });

  await expect.poll(() => relay.emails.length, { timeout: 15_000 }).toBe(1);
  const sent = relay.emails[0]!;
  expect(sent.body.to).toBe(email);
  const link = new URL(sent.body.blocks.find((block) => block.type === "button")!.link);
  expect(link.origin + link.pathname).toBe(`${MANAGED_ASSIGNMENT.publicOrigin}/reset-password`);
  const token = link.hash.slice(1);

  const fresh = createBrowser(env.url, MANAGED_ASSIGNMENT.publicOrigin);
  const reset = await fresh.post("/api/auth/reset-password", { token, newPassword });
  expect(reset.status).toBe(200);

  expect(await (await owner.get("/api/auth/get-session")).json()).toBeNull();

  const signedIn = await fresh.post("/api/auth/sign-in/email", { email, password: newPassword });
  expect(signedIn.status).toBe(200);
  const after = await fresh.graphql("{ me { id email hasPassword } }");
  const afterBody = (await after.json()) as {
    data: { me: { id: string; email: string; hasPassword: boolean } };
  };
  expect(afterBody).toEqual({
    data: { me: { id: expect.any(String) as unknown, email, hasPassword: true } },
  });
  const ownerId = afterBody.data.me.id;

  const second = await startManagedSignIn(env);
  const managed = await postManagedTicket(
    env,
    await accounts.signTicket(managedTicketClaims(second.state)),
    second.state,
  );
  const managedMe = await fetch(`${env.url}/api/graphql`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: sessionCookieOf(managed)!,
    },
    body: JSON.stringify({ query: "{ me { id email hasPassword } }" }),
  });
  expect(await managedMe.json()).toEqual({
    data: { me: { id: ownerId, email, hasPassword: true } },
  });
});
