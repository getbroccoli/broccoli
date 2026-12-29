import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import {
  PERMISSION_PROFILES,
  PrincipalSecurityContext,
  type Grant,
  type PermissionProfile,
  type ProfileDefinitions,
  type SecurityContext,
} from "@getbroccoli/sdk/security";
import type { Orm } from "@getbroccoli/sdk/db";
import { onTestFinished } from "vitest";

import { createAgentActivityService } from "../../src/core/agentAccess";
import { moduleOffRepository } from "../../src/core/moduleOff";
import { createModuleOptionsService } from "../../src/core/moduleOptions";
import {
  createBuildApprovals,
  createSandboxService,
  type SandboxReadoutService,
} from "../../src/core/sandboxes";
import {
  createMcpAgentToolService,
  createSandboxReviewService,
} from "../../src/modules/mcpAgents/app";
import { registerMcpAgentTools } from "../../src/modules/mcpAgents/mcp";
import { employeeDirectory } from "../../src/modules/employees";
import { createModulePackageService } from "../../src/modules/modulePackages";
import { agentConnectionService } from "./agentConnectionService";
import { availableReleaseCapability, testLiveImage } from "./sandboxBuildApproval";
import { noOperationRunner } from "./noAgentOperations";
import type { SandboxLive } from "./sandboxes";
import { taskService } from "./services";
import { fileStorage } from "./statelessServices";
import type { TestSeed } from "./testSeed";

/**
 * A signed-in user linked to `employeeId`: holding the built-in `profiles` (read from
 * `definitions`, by default code's), or only `grants`, as a profile no release ships, such as one
 * that reads just the caller's reports.
 */
export function signedIn(
  orm: Orm,
  options: {
    employeeId: string | null;
    agentConnection?: { id: string; scopes: readonly string[] };
  } & (
    | { profiles: readonly PermissionProfile[]; definitions?: ProfileDefinitions }
    | { grants: readonly Grant[] }
  ),
) {
  const profiles = "profiles" in options ? options.profiles : (["EMPLOYEE"] as const);
  return PrincipalSecurityContext.user(
    {
      userId: `test-${options.employeeId ?? profiles.join("-")}`,
      email: "user@example.com",
      isOwner: profiles.includes("OWNER"),
      permissionProfiles: profiles,
      employeeId: options.employeeId,
    },
    employeeDirectory(orm),
    {
      profiles:
        "grants" in options
          ? {
              ...PERMISSION_PROFILES,
              EMPLOYEE: { builtIn: true, grants: options.grants, operations: [] },
            }
          : options.definitions,
      agentConnection: options.agentConnection && {
        id: options.agentConnection.id,
        scopes: new Set(options.agentConnection.scopes),
      },
    },
  );
}

/** The person's agent using a connection that may publish a sandbox preview. */
export function publishingAgent(orm: Orm, person: SecurityContext, connectionId: string) {
  return PrincipalSecurityContext.user(person.user!, employeeDirectory(orm), {
    agentConnection: {
      id: connectionId,
      scopes: new Set(["broccoli:read", "broccoli:write", "broccoli:publish"]),
    },
  });
}

/** A signed-in actor using another employee's profiles. */
export function actingAs(
  orm: Orm,
  {
    actor,
    employeeId,
    profiles = ["EMPLOYEE"],
    definitions,
  }: {
    actor: SecurityContext;
    employeeId: string;
    profiles?: readonly PermissionProfile[];
    definitions?: ProfileDefinitions;
  },
) {
  assert(actor.user);
  return PrincipalSecurityContext.user(
    { ...actor.user, employeeId, permissionProfiles: profiles, isOwner: false },
    employeeDirectory(orm),
    { actor: actor.user, profiles: definitions },
  );
}

/** A non-owner who develops modules, with its own agent connection. */
export async function developerAgent(live: SandboxLive, seed: TestSeed) {
  const developer = await seed.user({ email: "developer@example.com" });
  const { connectionId } = await seed.agentConnection({ userId: developer.id });
  return PrincipalSecurityContext.user(
    {
      userId: developer.id,
      email: developer.email,
      isOwner: false,
      employeeId: null,
      permissionProfiles: ["EMPLOYEE"],
    },
    employeeDirectory(live.dependencies.orm),
    {
      agentConnection: { id: connectionId, scopes: live.agent.agentConnection!.scopes },
      profiles: {
        ...PERMISSION_PROFILES,
        EMPLOYEE: { ...PERMISSION_PROFILES.EMPLOYEE, operations: ["DEVELOP_MODULES"] },
      },
    },
  );
}

/** An MCP client for `ctx` whose server registers the sandbox tools on `live`. */
export async function sandboxClient(
  live: SandboxLive,
  ctx: SecurityContext,
  sandboxes = createSandboxService({
    ...live.dependencies,
    copyLive: () => Promise.resolve({ bytes: 0, imagesSkipped: 0 }),
  }),
  {
    readouts,
    stopAfterRelease,
  }: {
    readouts?: SandboxReadoutService;
    stopAfterRelease?: (request: { buildId: string; releaseId: string }) => void;
  } = {},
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
      operations: noOperationRunner,
      activity: createAgentActivityService(core),
      logger: core.logger,
      sandboxes: {
        sandboxes,
        readouts,
        stopAfterRelease,
        approvals: createBuildApprovals({
          ...core,
          ...testLiveImage,
          releaseCapability: availableReleaseCapability(core.transact),
        }),
        demoOwnerName: "Avery Stone",
        readModulesOff: async () => [...(await moduleOffRepository(core.orm).readAll()).values()],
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
