import {
  createBrowser,
  expect,
  signInEmployee,
  startModulesServer,
  tempSandboxFolder,
  test,
  TEST_OWNER,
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
