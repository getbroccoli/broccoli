import { sql } from "drizzle-orm";
import { createModules } from "@getbroccoli/api";
import { onTestFinished } from "vitest";

import {
  callMcpTool,
  claimFreshPackageRun,
  connectAgent,
  createBrowser,
  createLogger,
  expect,
  optionalModules,
  registerAgentClient,
  sandboxAgentTest,
  startServer,
  SYSTEM,
  TEST_OWNER,
  type TestEnv,
  testLiveImage,
  waitForStartup,
} from "#test/support";

const test = sandboxAgentTest.extend<{ publishing: Awaited<ReturnType<typeof startPublishing>> }>({
  publishing: async ({ env, live }, use) => {
    const { claim, service, control, receipt } = await claimFreshPackageRun(
      live,
      testLiveImage.releaseIdentity,
    );
    await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
    await control.reportRunState(SYSTEM, claim.credential, {
      state: "READY",
      releaseIdentity: testLiveImage.releaseIdentity,
    });
    await use(
      await startPublishing(env, service, {
        sandboxId: claim.sandboxId,
        runId: claim.id,
        buildDigest: receipt.buildDigest,
      }),
    );
  },
});

test("answers the owner's publish request with a pending attempt before live stops", async ({
  publishing,
  orm,
}) => {
  const { browser, input, stopped } = publishing;

  const response = await browser.graphql(
    `mutation ($input: SandboxVersionPublishInput!) {
      sandboxes { publishVersion(input: $input) {
        attempt { outcome phase requestedByAgent } error { __typename }
      } }
    }`,
    { input },
  );

  expect(await response.json()).toEqual({
    data: {
      sandboxes: {
        publishVersion: {
          attempt: {
            outcome: "PUBLISH_IN_PROGRESS",
            phase: "RELEASE_REQUESTED",
            requestedByAgent: false,
          },
          error: null,
        },
      },
    },
  });
  await stopped;
  expect(
    (
      await orm.execute(sql`
    select phase from module_builds where tested_in_run = ${input.runId}
  `)
    ).rows,
  ).toEqual([{ phase: "RELEASE_REQUESTED" }]);
});

test("answers the agent's review request before live stops for auto-publish", async ({
  env,
  live,
  publishing,
  orm,
}) => {
  const { browser, input, url, stopped } = publishing;
  await env.changeUserName(TEST_OWNER.email, "Avery Stone");
  await env.seed.employee({
    userId: live.owner.user!.userId,
    firstName: "Avery",
    lastName: "Stone",
  });
  // The OAuth helpers use only the URL, so use the server that handles the publish request.
  const agentHost = { url } as TestEnv;
  const clientId = await registerAgentClient(agentHost, "Sandbox developer");
  const { accessToken } = await connectAgent(agentHost, browser, {
    clientId,
    scope: "broccoli:read broccoli:write offline_access",
  });
  const switchResponse = await browser.graphql(`mutation {
    sandboxes { setAutoPublish(input: {on: true}) { autoPublish error { __typename } } }
  }`);
  expect(await switchResponse.json()).toEqual({
    data: { sandboxes: { setAutoPublish: { autoPublish: true, error: null } } },
  });

  const response = await callMcpTool(agentHost, accessToken, "sandbox_request_review", {
    sandboxId: input.sandboxId,
  });

  expect(await response.json()).toMatchObject({
    result: { structuredContent: { taskId: expect.any(String) as string } },
  });
  await stopped;
  expect(
    (
      await orm.execute(sql`
    select phase, requested_by_agent from module_builds where tested_in_run = ${input.runId}
  `)
    ).rows,
  ).toEqual([{ phase: "RELEASE_REQUESTED", requested_by_agent: true }]);
  expect(
    (
      await orm.execute(sql`
    select title from tasks where record_id = ${input.sandboxId} and status = 'to_do'
  `)
    ).rows,
  ).toEqual([{ title: "Avery Stone's agent published version 0.1.0" }]);
});

async function startPublishing(
  env: TestEnv,
  sandboxes: Parameters<typeof createModules>[1]["sandboxes"],
  input: { sandboxId: string; runId: string; buildDigest: string },
) {
  const stopped = Promise.withResolvers<void>();
  const deployment = { mode: "self_hosted" } as const;
  const running = await startServer(
    { deployment, databaseUrl: env.db.url, port: 0, dataDir: env.dataDir },
    createLogger("silent"),
    (core) =>
      createModules(core, {
        ...testLiveImage,
        deployment,
        sandboxes,
        modules: optionalModules({ timeOff: true }),
        brandLookupUrl: null,
        slack: null,
        broccoliAiUrl: null,
        resendApiUrl: "https://example.com",
        openRouter: { url: "https://example.com", key: null },
        releaseCapability: {
          transact: core.transact,
          refusal: () => Promise.resolve(null),
          readBackup: () => Promise.resolve(null),
        },
      }),
    { afterStop: () => Promise.resolve(stopped.resolve()) },
  );
  onTestFinished(() => running.stop());
  expect(await waitForStartup(running)).toMatchObject({ status: "ready" });
  const browser = createBrowser(running.url);
  expect((await browser.post("/api/auth/sign-in/email", TEST_OWNER)).status).toBe(200);
  return { url: running.url, browser, input, stopped: stopped.promise };
}
