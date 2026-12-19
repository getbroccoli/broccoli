import { createModules, loadLiveBuildPackages } from "@getbroccoli/api";
import { onTestFinished } from "vitest";

import {
  createBrowser,
  createLogger,
  expect,
  optionalModules,
  signInEmployee,
  startServer,
  tempSandboxFolder,
  test,
  testLiveImage,
  TEST_OWNER,
  waitForStartup,
} from "#test/support";

test("an admin lists optional modules and turns Time off off and back on", async ({
  databaseUrl,
  seed,
}) => {
  await seed.owner();
  const credentials = { email: "ada@example.com", password: TEST_OWNER.password };
  const admin = await seed.user({ ...credentials, permissionProfiles: ["ADMIN"] });
  await seed.employee({ firstName: "Ada", userId: admin.id });
  const dataDir = await tempSandboxFolder();
  let live = await startModulesServer(databaseUrl, dataDir);
  const browser = createBrowser(() => live.url);
  expect((await browser.post("/api/auth/sign-in/email", credentials)).status).toBe(200);

  const listed = await browser.graphql(
    `{ optionalModules { moduleId name origin needs off { cause } } }`,
  );
  expect(await listed.json()).toEqual({
    data: {
      optionalModules: [
        { moduleId: "timeOff", name: "Time off", origin: "BUILT_IN_MODULE", needs: [], off: null },
      ],
    },
  });

  const off = await browser.graphql(TURN_OFF);
  expect(await off.json()).toEqual({
    data: {
      optionalModules: {
        turnOff: {
          optionalModule: { moduleId: "timeOff", off: { cause: "TURNED_OFF_BY_ADMIN" } },
          error: null,
        },
      },
    },
  });
  await live.stopped;
  live = await startModulesServer(databaseUrl, dataDir);

  const on = await browser.graphql(TURN_ON);
  expect(await on.json()).toEqual({
    data: {
      optionalModules: {
        turnOn: { optionalModule: { moduleId: "timeOff", off: null }, error: null },
      },
    },
  });
  await live.stopped;
});

test("refuses an employee's switch over GraphQL", async ({ env }) => {
  await env.seed.owner();
  const { browser } = await signInEmployee(env, "Sam");

  const response = await browser.graphql(TURN_OFF);

  expect(await response.json()).toMatchObject({
    errors: [{ message: "Only admins can do this.", extensions: { code: "FORBIDDEN" } }],
  });
});

const TURN_OFF = `mutation {
  optionalModules {
    turnOff(moduleId: "timeOff") { optionalModule { moduleId off { cause } } error { __typename } }
  }
}`;

const TURN_ON = `mutation {
  optionalModules {
    turnOn(moduleId: "timeOff") { optionalModule { moduleId off { cause } } error { __typename } }
  }
}`;

async function startModulesServer(databaseUrl: string, dataDir: string) {
  const stopped = Promise.withResolvers<void>();
  const deployment = { mode: "self_hosted" } as const;
  const logger = createLogger("silent");
  const running = await startServer(
    { deployment, databaseUrl, dataDir, port: 0 },
    logger,
    async (core) => {
      const { modules, catalogue, removeStaging } = await loadLiveBuildPackages({
        ...core,
        ...testLiveImage,
        builtIn: optionalModules({ timeOff: true, expenses: false, inventory: false }),
      });
      onTestFinished(removeStaging);
      return createModules(core, {
        ...testLiveImage,
        deployment,
        modules,
        catalogue,
        brandLookupUrl: null,
        slack: null,
        broccoliAiUrl: null,
        resendApiUrl: "https://example.com",
        openRouter: { url: "https://example.com", key: null },
      });
    },
    { afterStop: () => Promise.resolve(stopped.resolve()) },
  );
  onTestFinished(() => running.stop());
  expect(await waitForStartup(running)).toMatchObject({ status: "ready" });
  return { url: running.url, stopped: stopped.promise };
}
