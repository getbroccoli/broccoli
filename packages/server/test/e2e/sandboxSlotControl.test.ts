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

test("each control socket claims only its own slot's run", async ({ live }) => {
  const agent = await sandboxControlSocket(live);
  const people = await sandboxControlSocket(live, undefined, false, "PEOPLE");
  const agentKey = await agent.createSlotCredential();
  const peopleKey = await people.createSlotCredential();
  const a = await live.start();
  await live.prepare(a.runId);

  expect(await people.claim(peopleKey)).toBeNull();
  expect(await agent.claim(agentKey)).toMatchObject({ slot: "AGENT", id: a.runId });
  const p = await live.service.start(live.owner, { ...demoSandbox, slot: "PEOPLE" });
  await live.prepare(p.runId);
  expect(await people.claim(peopleKey)).toMatchObject({ slot: "PEOPLE", id: p.runId });
});

test("the people control socket refuses the agent slot credential", async ({ live }) => {
  const agent = await sandboxControlSocket(live);
  const people = await sandboxControlSocket(live, undefined, false, "PEOPLE");
  const agentKey = await agent.createSlotCredential();
  await people.createSlotCredential();
  expect(
    await people.transport.send({ method: "POST", path: "/v1/claim", credential: agentKey }),
  ).toEqual({ status: 401, body: {} });
});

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
