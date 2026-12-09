import {
  configuredCandidateAdmission,
  modulePackageCatalog,
  selfHostedSlots,
} from "@getbroccoli/api";
import {
  callMcpMethod,
  callMcpTool,
  connectAgent,
  expect,
  MANAGED_ASSIGNMENT,
  registerAgentClient,
  signInAsManagedOwner,
  startManagedEnv,
  tempSandboxFolder,
  test,
} from "#test/support";

test("a managed agent slot apart from live's site offers candidate upload", async () => {
  const { names, instructions } = await agentToolsWithSlotAt("https://agent.sandboxes.example.org");

  expect(names).toEqual(expect.arrayContaining(["sandbox_submit_candidate", "sandbox_start"]));
  expect(instructions).toContain("sandbox_submit_candidate");
});

test("a managed agent slot on live's site offers demo tools without candidate upload", async () => {
  const { names, descriptions, instructions } = await agentToolsWithSlotAt(
    "https://agent.example.com",
  );

  expect(names).toEqual(
    expect.arrayContaining([
      "sandbox_start",
      "sandbox_status",
      "sandbox_stop",
      "sandbox_sign_in_as",
    ]),
  );
  expect(names).not.toContain("sandbox_submit_candidate");
  expect(descriptions.get("sandbox_start")).toMatch(/omit packageIds/i);
  expect(instructions).not.toContain("sandbox_submit_candidate");
});

test("a managed agent slot on live's site asks no write scope for the upload it hides", async () => {
  const { env, accessToken } = await agentWithSlotAt(
    "https://agent.example.com",
    "broccoli:read offline_access",
  );

  const response = await callMcpTool(env, accessToken, "sandbox_submit_candidate");

  expect(response.status).toBe(200);
});

async function agentToolsWithSlotAt(fixedOrigin: string) {
  const { env, accessToken } = await agentWithSlotAt(
    fixedOrigin,
    "broccoli:read broccoli:write offline_access",
  );
  const listed = await callMcpMethod(env, accessToken, "tools/list");
  const { result } = (await listed.json()) as {
    result: { tools: { name: string; description: string }[] };
  };
  const initialized = await callMcpMethod(env, accessToken, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "Test client", version: "1" },
  });
  const {
    result: { instructions },
  } = (await initialized.json()) as { result: { instructions: string } };
  return {
    names: result.tools.map((tool) => tool.name),
    descriptions: new Map(result.tools.map((tool) => [tool.name, tool.description])),
    instructions,
  };
}

async function agentWithSlotAt(fixedOrigin: string, scope: string) {
  const sandboxSlots = selfHostedSlots({
    slots: [
      { slot: "AGENT", slotFolder: await tempSandboxFolder(), site: { fixedOrigin }, port: 0 },
    ],
    release: "1.0",
    packages: modulePackageCatalog,
    admission: configuredCandidateAdmission({
      mode: "managed",
      instanceId: "test",
      accountsOrigin: "https://accounts.example.com",
      mailRelayUrl: "https://mail.example.com",
    }),
    prepareCommand: [process.execPath, "-e", "process.exit(0)"],
  });
  const { env, accounts } = await startManagedEnv({ sandboxSlots });
  const owner = await signInAsManagedOwner(env, accounts);
  const clientId = await registerAgentClient(env, "Demo agent");
  const { accessToken } = await connectAgent(env, owner, {
    clientId,
    scope,
    resource: MANAGED_ASSIGNMENT.publicOrigin + "/api/mcp",
  });
  return { env, accessToken };
}
