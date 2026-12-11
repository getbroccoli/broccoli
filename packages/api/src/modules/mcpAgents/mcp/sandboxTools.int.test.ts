import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  PERMISSION_PROFILES,
  PrincipalSecurityContext,
  type SecurityContext,
} from "@getbroccoli/sdk/security";
import { onTestFinished } from "vitest";

import {
  agentConnectionService,
  employeeDirectory,
  expect,
  fileStorage,
  type SandboxLive,
  sandboxTest,
  taskService,
} from "#test/support";
import { createAgentActivityService } from "../../../core/agentAccess";
import { createModuleOptionsService } from "../../../core/moduleOptions";
import { createSandboxService } from "../../../core/sandboxes";
import { createModulePackageService } from "../../modulePackages";
import { createMcpAgentToolService, createSandboxReviewService } from "../app";
import { registerMcpAgentTools } from "./mcpAgentTools";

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
  async ({ live, orm, seed }) => {
    const developer = await seed.user({ email: "developer@example.com" });
    const { connectionId } = await seed.agentConnection({ userId: developer.id });
    const ctx = PrincipalSecurityContext.user(
      {
        userId: developer.id,
        email: developer.email,
        isOwner: false,
        employeeId: null,
        permissionProfiles: ["EMPLOYEE"],
      },
      employeeDirectory(orm),
      {
        agentConnection: { id: connectionId, scopes: live.agent.agentConnection!.scopes },
        profiles: {
          ...PERMISSION_PROFILES,
          EMPLOYEE: { ...PERMISSION_PROFILES.EMPLOYEE, operations: ["DEVELOP_MODULES"] },
        },
      },
    );
    const agent = await sandboxClient(live, ctx);

    const started = await agent.callTool({ name: "sandbox_start", arguments: { name: "Preview" } });

    expect(started.structuredContent).toMatchObject({ sandboxId: expect.any(String) as string });
    const { sandboxId } = started.structuredContent as { sandboxId: string };
    expect((await live.service.read(live.owner, sandboxId)).startingData).toBe("DEMO_DATA");
  },
);

async function sandboxClient(
  live: SandboxLive,
  ctx: SecurityContext,
  sandboxes = createSandboxService({
    ...live.dependencies,
    copyLive: () => Promise.resolve({ bytes: 0, imagesSkipped: 0 }),
  }),
) {
  const core = live.dependencies;
  const tasks = taskService(core.orm);
  const server = new McpServer({ name: "Broccoli", version: "1" });
  registerMcpAgentTools(
    server,
    { ctx, clientId: "client", origin: "https://example.com", reach: null },
    {
      tools: createMcpAgentToolService({
        ...core,
        tasks,
        moduleOptions: createModuleOptionsService({ ...core, declarations: () => new Map() }),
      }),
      toolParts: [],
      activity: createAgentActivityService(core),
      logger: core.logger,
      sandboxes: {
        sandboxes,
        demoOwnerName: "Avery Stone",
        packages: createModulePackageService({
          ...core,
          connections: agentConnectionService(core.orm),
          files: fileStorage,
          uploadKey: () => Promise.resolve("test-upload-key"),
        }),
        review: createSandboxReviewService({
          ...core,
          sandboxes,
          tasks,
          directoryOf: employeeDirectory,
        }),
      },
    },
  );
  const [serverEnd, clientEnd] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "agent", version: "1" });
  onTestFinished(async () => {
    await Promise.all([client.close(), server.close()]);
  });
  await Promise.all([server.connect(serverEnd), client.connect(clientEnd)]);
  return client;
}
