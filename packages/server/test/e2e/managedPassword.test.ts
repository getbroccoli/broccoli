import { onTestFinished } from "vitest";

import {
  createBrowser,
  expect,
  MANAGED_ASSIGNMENT,
  MANAGED_INSTANCE_CREDENTIAL,
  signInAsManagedOwner,
  startFakeMailRelay,
  startManagedEnv,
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
  expect(sent.headers.authorization).toBe(`Bearer ${MANAGED_INSTANCE_CREDENTIAL}`);
  expect(sent.body.to).toBe(email);
  const link = new URL(sent.body.blocks.find((block) => block.type === "button")!.link);
  expect(link.origin + link.pathname).toBe(`${MANAGED_ASSIGNMENT.publicOrigin}/reset-password`);
  const token = link.hash.slice(1);
  expect(token).not.toBe("");

  const fresh = createBrowser(env.url, MANAGED_ASSIGNMENT.publicOrigin);
  const reset = await fresh.post("/api/auth/reset-password", { token, newPassword });
  expect(reset.status).toBe(200);

  expect(await (await owner.get("/api/auth/get-session")).json()).toBeNull();

  const signedIn = await fresh.post("/api/auth/sign-in/email", { email, password: newPassword });
  expect(signedIn.status).toBe(200);
  const after = await fresh.graphql("{ me { email hasPassword } }");
  expect(await after.json()).toEqual({
    data: { me: { email, hasPassword: true } },
  });
});
