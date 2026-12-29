import { eq, sql } from "drizzle-orm";
import { SDK_VERSION } from "@getbroccoli/sdk/module";

import { developerAgent, expect, sandboxRuns, sandboxClient, sandboxTest } from "#test/support";
import { WEB_SDK_VERSION } from "../../../core/modulePackageWeb";
import { createSandboxReadoutService } from "../../../core/sandboxes";

sandboxTest("sandbox_start defaults to a full snapshot for the owner's agent", async ({ live }) => {
  const agent = await sandboxClient(live, live.agent);

  const started = await agent.callTool({ name: "sandbox_start", arguments: { name: "Preview" } });

  expect(started.structuredContent).toMatchObject({ sandboxId: expect.any(String) as string });
  const { sandboxId } = started.structuredContent as { sandboxId: string };
  expect((await live.service.read(live.owner, sandboxId)).startingData).toBe("FULL_SNAPSHOT");
});

sandboxTest(
  "sandbox_start defaults to demo data for the owner's agent when live can't be copied",
  async ({ live }) => {
    const agent = await sandboxClient(live, live.agent, live.service);

    const started = await agent.callTool({ name: "sandbox_start", arguments: { name: "Preview" } });

    expect(started.structuredContent).toMatchObject({ sandboxId: expect.any(String) as string });
    const { sandboxId } = started.structuredContent as { sandboxId: string };
    expect((await live.service.read(live.owner, sandboxId)).startingData).toBe("DEMO_DATA");
  },
);

sandboxTest(
  "sandbox_start defaults to demo data for a non-owner's agent",
  async ({ live, seed }) => {
    const ctx = await developerAgent(live, seed);
    const agent = await sandboxClient(live, ctx);

    const started = await agent.callTool({ name: "sandbox_start", arguments: { name: "Preview" } });

    expect(started.structuredContent).toMatchObject({ sandboxId: expect.any(String) as string });
    const { sandboxId } = started.structuredContent as { sandboxId: string };
    expect((await live.service.read(live.owner, sandboxId)).startingData).toBe("DEMO_DATA");
  },
);

sandboxTest(
  "sandbox_mail distinguishes a run the slot is not serving from an ended run",
  async ({ live, orm }) => {
    const { runId } = await live.start();
    await orm.update(sandboxRuns).set({ state: "READY" }).where(eq(sandboxRuns.id, runId));
    const readouts = createSandboxReadoutService({
      ...live.dependencies,
      readouts: { transportFor: () => ({ get: () => Promise.resolve({ status: 404, body: {} }) }) },
    });
    const agent = await sandboxClient(live, live.agent, live.service, { readouts });
    const mail = () => agent.callTool({ name: "sandbox_mail", arguments: { runId } });

    expect.soft(await mail()).toMatchObject({
      isError: true,
      _meta: { "broccoli/errorCode": "CONFLICT", "broccoli/errorReason": "RUN_NOT_SERVED" },
    });
    await live.end(runId);
    expect.soft(await mail()).toMatchObject({
      isError: true,
      _meta: { "broccoli/errorCode": "CONFLICT", "broccoli/errorReason": "RUN_ENDED" },
    });
  },
);

sandboxTest(
  "sandbox_status lists live's modules that are off with live's SDK versions",
  async ({ live, orm }) => {
    const digest = "sha256:" + "a".repeat(64);
    await orm.execute(sql`
      insert into module_off (module_id, cause, reason, detail, digest, release)
      values ('acme.leaveReports', 'stopped_working', 'sdk_range_unmet',
        'SDK_RANGE_UNMET', ${digest}, '1.0')
    `);
    const agent = await sandboxClient(live, live.agent);

    const status = await agent.callTool({ name: "sandbox_status", arguments: {} });

    expect(status.structuredContent).toHaveProperty("live", {
      sdk: SDK_VERSION,
      webSdk: WEB_SDK_VERSION,
      modulesOff: [
        {
          moduleId: "acme.leaveReports",
          cause: "stopped_working",
          reason: "sdk_range_unmet",
          detail: "SDK_RANGE_UNMET",
          digest,
        },
      ],
    });
  },
);
