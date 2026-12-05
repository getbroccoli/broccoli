import { onTestFinished } from "vitest";
import {
  connectDatabase,
  createJobRunner,
  createLogger,
  createSecretBox,
  demoSandbox,
  expect,
  preparedSandboxTest as test,
  sandboxGraphql,
  sandboxHost,
  sandboxRows,
  sandboxSignIn,
  signSandboxTicket,
  startFakeResend,
  TestSeed,
  testTransactor,
} from "#test/support";

test("disables password sign-in, invite acceptance and the setup routes", async ({
  live,
  prepared,
}) => {
  const host = await sandboxHost(live, prepared);
  for (const path of [
    "/api/auth/sign-in/email",
    "/api/auth/invite/accept",
    "/api/auth/setup",
    "/api/auth/setup/start",
    "/api/auth/setup/demo",
    "/api/auth/setup/demo/reset",
    "/api/setup/start",
  ]) {
    const response = await fetch(new URL(path, host.url), {
      method: "POST",
      headers: { "content-type": "application/json", origin: host.url },
      body: JSON.stringify({ email: "owner@example.com", password: "demo-owner-password" }),
    });
    expect(response.status, path).toBe(404);
  }
});

test("reports the sandbox name and release in setup", async ({ live, prepared }) => {
  const host = await sandboxHost(live, prepared);
  expect(await sandboxGraphql(host.url, "{ setup { mode sandbox { name release } } }")).toEqual({
    data: {
      setup: {
        mode: "SANDBOX",
        sandbox: { name: demoSandbox.name, release: live.dependencies.release },
      },
    },
  });
});

test("the sandbox owner sees no AI configuration", async ({ live, prepared }) => {
  const host = await sandboxHost(live, prepared);
  const ticket = signSandboxTicket(
    { ...prepared, userId: live.owner.user!.userId },
    host.sandboxKey,
    new Date(),
  );
  const signIn = await sandboxSignIn(host.url, ticket);
  expect(signIn.status).toBe(303);
  const cookie = signIn.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  expect(await sandboxGraphql(host.url, "{ setup { id ai { id source } } }", cookie)).toEqual({
    data: { setup: { id: "instance", ai: null } },
  });
});

test("drops a queued password-reset email even with a configured mail provider", async ({
  live,
  prepared,
}) => {
  const mail = await startFakeResend();
  onTestFinished(() => mail.stop());
  const host = await sandboxHost(live, prepared, { resendApiUrl: mail.url });
  const logger = createLogger("silent");
  const db = connectDatabase(host.databaseUrl, logger);
  onTestFinished(() => db.close());
  const user = await new TestSeed(db.orm).user({
    email: "person@sandbox.invalid",
    password: "demo-person-password",
  });
  const box = createSecretBox(host.sandboxKey);
  await sandboxRows(
    host.databaseUrl,
    "update instance set mail_source='resend_api',mail_from='broccoli@example.com',encrypted_mail_secret=$1,mail_link_origin=$2",
    [box.encrypt("test-mail-key"), host.url],
  );
  const runner = createJobRunner(host.databaseUrl, logger);
  onTestFinished(() => runner.stop());
  await runner.start([]);
  await testTransactor(db.orm)((tx) =>
    runner.queue.send(tx, "instance.sendPasswordResetEmail", {
      userId: user.id,
      encryptedToken: box.encrypt("reset-token"),
    }),
  );
  await expect
    .poll(
      () =>
        sandboxRows(
          host.databaseUrl,
          "select state from pgboss.job where name='instance.sendPasswordResetEmail' and data->>'userId'=$1",
          [user.id],
        ),
      { timeout: 15_000 },
    )
    .toEqual([{ state: "completed" }]);
  expect(mail.emails).toHaveLength(0);
});
