import { PERMISSION_PROFILES, PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import { demoSandbox, emptyEmployeeDirectory, expect, sandboxTest } from "#test/support";
import { createSandboxService } from "./sandboxService";

const fullSnapshot = { ...demoSandbox, startingData: "FULL_SNAPSHOT" } as const;
const availableCopy = () => Promise.resolve({ bytes: 0 });

sandboxTest("starts a full snapshot for the owner's agent", async ({ live }) => {
  const service = createSandboxService({ ...live.dependencies, copyLive: availableCopy });

  const { sandboxId } = await service.start(live.agent, fullSnapshot);

  expect(await service.read(live.owner, sandboxId)).toMatchObject({
    startingData: "FULL_SNAPSHOT",
  });
});

sandboxTest("restarts a stopped full snapshot with its stored starting data", async ({ live }) => {
  const service = createSandboxService({ ...live.dependencies, copyLive: availableCopy });
  const { sandboxId } = await service.start(live.agent, fullSnapshot);
  await service.stop(live.agent, { sandboxId });

  const restarted = await service.startStored(live.agent, { sandboxId });

  expect(restarted).toMatchObject({ sandboxId, state: "PREPARING" });
  expect(await service.read(live.owner, sandboxId)).toMatchObject({
    startingData: "FULL_SNAPSHOT",
  });
});

sandboxTest("refuses a full snapshot for a non-owner's agent", async ({ live, seed }) => {
  const user = await seed.user({ email: "developer@example.com" });
  const { connectionId } = await seed.agentConnection({ userId: user.id });
  const agent = PrincipalSecurityContext.user(
    {
      userId: user.id,
      email: user.email,
      isOwner: false,
      employeeId: null,
      permissionProfiles: ["EMPLOYEE"],
    },
    emptyEmployeeDirectory,
    {
      agentConnection: { id: connectionId, scopes: live.agent.agentConnection!.scopes },
      profiles: {
        ...PERMISSION_PROFILES,
        EMPLOYEE: { ...PERMISSION_PROFILES.EMPLOYEE, operations: ["DEVELOP_MODULES"] },
      },
    },
  );
  const service = createSandboxService({ ...live.dependencies, copyLive: availableCopy });

  await expect(service.start(agent, fullSnapshot)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only the owner's agent can start a sandbox on a copy of live.",
  });
});

sandboxTest("refuses a full snapshot when the copier is absent", async ({ live }) => {
  await expect(live.service.start(live.agent, fullSnapshot)).rejects.toMatchObject({
    code: "UNAVAILABLE",
    message: "Live copy isn't available on this installation.",
  });
});
