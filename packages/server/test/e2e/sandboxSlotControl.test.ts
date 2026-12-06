import { expect, sandboxControlSocket, sandboxTest as test, demoSandbox } from "#test/support";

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
