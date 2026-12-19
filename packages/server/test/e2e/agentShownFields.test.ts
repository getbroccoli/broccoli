import { seedItem } from "@getbroccoli/module-example/testing";
import {
  callMcpTool,
  connectAgent,
  databaseFor,
  expect,
  exampleTest as test,
  registerAgentClient,
} from "#test/support";

test("an agent reads an item's members only once the item is active", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();
  const mia = await env.seed.employee({ firstName: "Mia" });
  const orm = databaseFor(env);
  const planned = await seedItem(orm, { reference: "P-1", memberIds: [mia.id] });
  const active = await seedItem(orm, { reference: "A-1", memberIds: [mia.id], status: "active" });
  const clientId = await registerAgentClient(env, "Reading agent");
  const agent = await connectAgent(env, owner, { clientId, scope: "broccoli:read offline_access" });
  const valuesOf = async (recordId: string) => {
    const read = await callMcpTool(env, agent.accessToken, "example_read_item", { recordId });
    const body = (await read.json()) as { result: { structuredContent: { values: object } } };
    return body.result.structuredContent.values;
  };

  expect(await valuesOf(planned)).not.toHaveProperty("members");
  expect(await valuesOf(active)).toMatchObject({ status: "active", members: [mia.id] });
});
