import { selfHostedSlots } from "@getbroccoli/api";
import {
  expect,
  sandboxAgentTest,
  tempSandboxFolder,
  TEST_OWNER,
  type Browser,
} from "#test/support";

const create = `mutation($input: CreateSandboxInput!) {
  sandboxes { createSandbox(input: $input) { sandbox { slot } error { __typename } } }
}`;
const input = { name: "People demo", startingData: "DEMO_DATA" };

const test = sandboxAgentTest.extend<{ browser: Browser }>({
  browser: async ({ env, live }, use) => {
    const slots = selfHostedSlots({
      slots: await Promise.all(
        (["AGENT", "PEOPLE", "SECOND_PEOPLE"] as const).map(async (slot) => ({
          slot,
          slotFolder: await tempSandboxFolder(),
          port: 0,
        })),
      ),
      databases: live.dependencies.databases,
      release: live.dependencies.release,
      admission: live.dependencies.admission,
      packages: live.dependencies.packages,
      prepareCommand: [process.execPath, "-e", "process.exit(0)"],
    });
    await env.restart({
      sandboxSlots: {
        ...slots,
        slots: (core) => ({ ...slots.slots(core), jobs: {} }),
      },
    });
    await use((await env.signIn(TEST_OWNER)).browser);
  },
});

test("the Settings create mutation accepts Second people while People is occupied", async ({
  browser,
}) => {
  const first = await browser.graphql(create, { input: { ...input, slot: null } });
  expect(await first.json()).toMatchObject({
    data: { sandboxes: { createSandbox: { sandbox: { slot: "PEOPLE" }, error: null } } },
  });
  const second = await browser.graphql(create, { input: { ...input, slot: "SECOND_PEOPLE" } });
  expect(await second.json()).toMatchObject({
    data: { sandboxes: { createSandbox: { sandbox: { slot: "SECOND_PEOPLE" }, error: null } } },
  });
});

test("Settings refuses the agent slot as a create input", async ({ browser }) => {
  const result = await browser.graphql(create, { input: { ...input, slot: "AGENT" } });
  expect(await result.json()).toMatchObject({
    data: {
      sandboxes: { createSandbox: { sandbox: null, error: { __typename: "InvalidInputError" } } },
    },
  });
});
