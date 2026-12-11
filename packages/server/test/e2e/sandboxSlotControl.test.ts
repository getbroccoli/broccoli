import { createSlotControlService } from "@getbroccoli/api/testing";
import {
  createSandboxService,
  demoSandbox,
  expect,
  sandboxControlSocket,
  sandboxRuns,
  sandboxTest as test,
  SYSTEM,
} from "#test/support";

test("an assigned run refuses a mismatched runner without marking contact and accepts the matching image", async ({
  live,
  orm,
}) => {
  const releaseIdentity = "sha256:" + "1".repeat(64);
  const dependencies = { ...live.dependencies, releaseIdentity };
  const service = createSandboxService(dependencies);
  const { runId } = await service.start(live.agent, demoSandbox);
  await service.prepareRun(SYSTEM, runId);
  const channel = await sandboxControlSocket({
    ...live,
    control: createSlotControlService(dependencies),
  });
  const credential = await channel.createSlotCredential();
  const claim = (image: string) =>
    channel.transport.send({
      method: "POST",
      path: "/v1/claim",
      credential,
      body: { releaseIdentity: image },
    });

  expect(await claim("sha256:" + "2".repeat(64))).toEqual({ status: 409, body: {} });
  expect(channel.onContact).not.toHaveBeenCalled();
  expect(
    await orm
      .select({ state: sandboxRuns.state, credential: sandboxRuns.credentialHash })
      .from(sandboxRuns),
  ).toEqual([{ state: "RELEASING", credential: null }]);
  expect(await claim(releaseIdentity)).toMatchObject({ status: 200, body: { run: { id: runId } } });
  expect(channel.onContact).toHaveBeenCalledOnce();
});
