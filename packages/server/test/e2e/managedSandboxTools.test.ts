import { configuredCandidateAdmission, modulePackageCatalog, selfHostedSlots } from "@broccoli/api";
import {
  callMcpMethod,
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
  const sandboxSlots = selfHostedSlots({
    slots: [
      {
        slot: "AGENT",
        slotFolder: await tempSandboxFolder(),
        site: { fixedOrigin: "https://agent.sandboxes.example.org" },
        port: 0,
      },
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
    scope: "broccoli:read broccoli:write offline_access",
    resource: MANAGED_ASSIGNMENT.publicOrigin + "/api/mcp",
  });

  const response = await callMcpMethod(env, accessToken, "tools/list");
  const { result } = (await response.json()) as {
    result: { tools: { name: string; description: string }[] };
  };
  expect(result.tools.map((tool) => tool.name)).toEqual(
    expect.arrayContaining([
      "sandbox_submit_candidate",
      "sandbox_start",
      "sandbox_status",
      "sandbox_stop",
      "sandbox_sign_in_as",
    ]),
  );

  const initialized = await callMcpMethod(env, accessToken, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "Test client", version: "1" },
  });
  const {
    result: { instructions },
  } = (await initialized.json()) as { result: { instructions: string } };
  expect(instructions).toContain("sandbox_submit_candidate");
  expect((await fetch(env.url + "/api/module-packages", { method: "POST" })).status).not.toBe(404);
});
