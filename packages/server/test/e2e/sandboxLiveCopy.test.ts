import { onTestFinished } from "vitest";
// Supply the real adapter to the sandbox fixture, whose default prepare launcher is inert.
// eslint-disable-next-line boundaries/no-unknown-dependencies
import { liveDatabaseCopy } from "../../../api/src/core/sandboxes/adapters/liveDatabaseCopy";
import {
  callMcpTool,
  connectDatabase,
  createJobRunner,
  createLogger,
  createProcessPrepareLauncher,
  createSandboxService,
  createSecretBox,
  demoSandbox,
  expect,
  sandboxAgentTest as test,
  sandboxGraphql,
  sandboxHost,
  sandboxPrepareCommand,
  sandboxRows,
  sandboxSignIn,
  startFakeResend,
  SYSTEM,
  TEST_OWNER,
  testTransactor,
} from "#test/support";

test("an agent can try a live copy with copied people and an isolated session and mail", async ({
  databaseUrl,
  env,
  live,
  slotAgent,
}) => {
  const copier = liveDatabaseCopy(databaseUrl);
  const service = createSandboxService({
    ...live.dependencies,
    copyLive: copier,
    prepareLauncher: createProcessPrepareLauncher({ command: sandboxPrepareCommand }),
  });
  const avery = await env.seed.user({ email: "avery.stone@example.com", name: "Avery Stone" });
  await env.seed.employee({
    firstName: "Avery",
    lastName: "Stone",
    email: avery.email,
    userId: avery.id,
  });
  const colleague = await env.seed.employee({ firstName: "Rowan", lastName: "Reed" });
  const liveSignIn = await env.browser().post("/api/auth/sign-in/email", TEST_OWNER);
  expect(liveSignIn.status).toBe(200);
  const liveCookie = cookies(liveSignIn);
  expect(liveCookie).toContain("session_token=");
  const changed = await slotAgent.browser.graphql(
    "mutation { sandboxes { setPreviewLiveCopy(input: {on: true}) { settings { liveCopy } } } }",
  );
  expect(await changed.json()).toMatchObject({
    data: { sandboxes: { setPreviewLiveCopy: { settings: { liveCopy: true } } } },
  });

  const ids = await service.start(live.agent, demoSandbox);
  await service.prepareRun(SYSTEM, ids.runId);
  const resend = await startFakeResend();
  onTestFinished(() => resend.stop());
  const host = await sandboxHost(live, ids, { resendApiUrl: resend.url });

  const status = await callMcpTool(env, slotAgent.accessToken, "sandbox_status", {
    sandboxId: ids.sandboxId,
  });
  expect(await status.json()).toMatchObject({
    result: {
      structuredContent: {
        sandboxes: [
          {
            startingData: "FULL_SNAPSHOT",
            run: { runId: ids.runId, state: "READY" },
            warning:
              "This preview holds a copy of live data: real people. Don't copy it into files, messages or code.",
          },
        ],
      },
    },
  });

  const ticket = await service.sampleTicket(live.agent, {
    runId: ids.runId,
    personName: "Avery Stone",
  });
  const signIn = await sandboxSignIn(host.url, ticket.ticket);
  expect(signIn.status).toBe(303);
  expect(
    await sandboxGraphql(
      host.url,
      `{
    me { id isOwner }
    employee(id: "${colleague.id}") { firstName lastName }
  }`,
      cookies(signIn),
    ),
  ).toEqual({
    data: {
      me: { id: avery.id, isOwner: false },
      employee: { firstName: "Rowan", lastName: "Reed" },
    },
  });
  expect(await sandboxGraphql(host.url, "{ me { id } }", liveCookie)).toEqual(
    await sandboxGraphql(host.url, "{ me { id } }"),
  );

  const logger = createLogger("silent");
  const db = connectDatabase(host.databaseUrl, logger);
  onTestFinished(() => db.close());
  const box = createSecretBox(host.sandboxKey);
  await sandboxRows(
    host.databaseUrl,
    `
    update instance set mail_source='resend_api', mail_from='broccoli@example.com',
      encrypted_mail_secret=$1, mail_link_origin=$2
  `,
    [box.encrypt("test-mail-key"), host.url],
  );
  const runner = createJobRunner(host.databaseUrl, logger);
  onTestFinished(() => runner.stop());
  await runner.start([]);
  await testTransactor(db.orm)((tx) =>
    runner.queue.send(tx, "instance.sendPasswordResetEmail", {
      userId: avery.id,
      encryptedToken: box.encrypt("sample-reset-token"),
    }),
  );
  await expect
    .poll(
      () =>
        sandboxRows(
          host.databaseUrl,
          `
    select template, "to" from sandbox_captured_mail where run_id=$1
  `,
          [ids.runId],
        ),
      { timeout: 15_000 },
    )
    .toEqual([{ template: "password_reset", to: avery.email }]);
  expect(resend.emails).toEqual([]);
}, 60_000);

function cookies(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";", 1)[0])
    .join("; ");
}
