/* eslint-disable max-lines -- Keep the app-page HTTP contracts on the shared page fixtures. */

import { onTestFinished } from "vitest";
import { exampleModule, exampleMigrations } from "@getbroccoli/module-example";
import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import { seedAsset, seedItem } from "@getbroccoli/module-example/testing";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";
import { recordsHandle, type Browser } from "@getbroccoli/api/testing";
import {
  TestEnv,
  databaseFor,
  employeeDirectory,
  exampleItems,
  testTransactor,
  exampleTest,
  expect,
  signInEmployee,
  test,
} from "#test/support";

exampleTest(
  "a coordinator's menu has All items under management and Assets, and the assets page opens by its address",
  async ({ env }) => {
    await env.seed.owner();
    const { browser } = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);

    expect(await appMenu(browser)).toEqual([
      {
        id: "/all-items",
        path: "/all-items",
        label: "All items",
        position: 10,
        moduleId: "acme.example",
        section: "MANAGEMENT",
      },
      {
        id: "/assets",
        path: "/assets",
        label: "Assets",
        position: 20,
        moduleId: "acme.example",
        section: "MAIN",
      },
    ]);
    expect(await appPage(browser, "/assets")).toMatchObject({
      id: "/assets",
      moduleId: "acme.example",
      specJson: {
        root: "page",
        elements: { page: { props: { title: "Assets" } }, newAsset: { type: "Dialog" } },
      },
      stateJson: { route: {} },
    });
  },
);

exampleTest(
  "an employee without the profile sees no management entry, yet All items opens with only their items",
  async ({ env }) => {
    await env.seed.owner();
    const sam = await signInEmployee(env, "Sam");
    const ben = await signInEmployee(env, "Ben", ["ADMIN"], "Okafor");
    const orm = databaseFor(env);
    const date = "2026-12-04";
    await seedItem(orm, { reference: "I-3", date, assigneeId: sam.id });
    await seedItem(orm, { reference: "I-2", date, assigneeId: ben.id });

    const menu = await appMenu(sam.browser);
    const page = await appPage(sam.browser, "/all-items");
    const items = await sam.browser.graphql(
      '{ records(recordType: "acme.example.Item") { edges { node { title } } } }',
    );

    expect(menu).toEqual([
      {
        id: "/assets",
        path: "/assets",
        label: "Assets",
        position: 20,
        moduleId: "acme.example",
        section: "MAIN",
      },
    ]);
    expect(page).toMatchObject({
      id: "/all-items",
      moduleId: "acme.example",
      specJson: { elements: { page: { props: { title: "All items" } } } },
    });
    expect(await items.json()).toEqual({
      data: { records: { edges: [{ node: { title: "I-3" } }] } },
    });
  },
);

exampleTest("an asset page and an item page open with their record", async ({ env }) => {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const orm = databaseFor(env);
  const asset = await seedAsset(orm, { name: "Truck-12" });
  const item = await seedItem(orm, { reference: "JOB-412", date: "2026-12-08", assetId: asset });

  expect(await appPage(ana.browser, "/assets/Truck-12")).toMatchObject({
    stateJson: { me: ana.id, route: { asset: { id: asset, title: "Truck-12" } } },
  });
  expect(await appPage(ana.browser, "/items/JOB-412")).toMatchObject({
    stateJson: { route: { item: { id: item, title: "JOB-412" } } },
  });
});

exampleTest(
  "/assets/new opens the page that adds an asset, even with an asset named new",
  async ({ env }) => {
    await env.seed.owner();
    const { browser } = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
    await seedAsset(databaseFor(env), { name: "new" });

    expect(await appPage(browser, "/assets/new")).toMatchObject({
      specJson: { elements: { page: { props: { title: "New asset" } } } },
      stateJson: { route: {} },
    });
  },
);

exampleTest(
  "an asset the viewer may not read, a missing asset and a shared reference open nothing",
  async ({ env }) => {
    await env.seed.owner();
    const sam = await signInEmployee(env, "Sam");
    const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
    const orm = databaseFor(env);
    await seedAsset(orm, { name: "Truck-12" });
    await seedItem(orm, { reference: "JOB-7", date: "2026-12-08" });
    await seedItem(orm, { reference: "JOB-7", date: "2026-12-09" });

    expect(await appPage(sam.browser, "/assets/Truck-12")).toBeNull();
    expect(await appPage(sam.browser, "/assets/Truck-99")).toBeNull();
    expect(await appPage(ana.browser, "/items/JOB-7")).toBeNull();
  },
);

test("a Broccoli without the Example has no app pages", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  expect(await appMenu(browser)).toEqual([]);
  expect(await appPage(browser, "/assets")).toBeNull();
});

exampleTest("the item page shows history for the item in its route", async ({ env }) => {
  const { admin: ben, other } = await exampleItems(env);
  const page = (await appPage(ben.browser, "/items/I-2")) as {
    specJson: { root: string; elements: { page: { children: string[] }; history: unknown } };
    stateJson: unknown;
  };
  expect(page.specJson).toMatchObject({
    root: "page",
    elements: {
      history: {
        type: "History",
        props: { recordType: "acme.example.Item", recordId: { $state: "/route/item/id" } },
      },
    },
  });
  expect(page.specJson.elements.page.children).toContain("history");
  expect(page).toMatchObject({ stateJson: { route: { item: { id: other } } } });
});

exampleTest("Ben reads his agent's change above his own change on the item", async ({ env }) => {
  const { orm, admin: ben, other } = await exampleItems(env);
  const response = await ben.browser.graphql("{ me { id email } }");
  const {
    data: { me },
  } = (await response.json()) as { data: { me: { id: string; email: string } } };
  const user = {
    userId: me.id,
    email: me.email,
    isOwner: false,
    employeeId: ben.id,
    permissionProfiles: ["ADMIN"],
  };
  const directory = employeeDirectory(orm);
  const person = PrincipalSecurityContext.user(user, directory);
  const agent = PrincipalSecurityContext.user(user, directory, {
    agentConnection: { id: "connection", scopes: new Set(["broccoli:write"]) },
  });
  const records = recordsHandle(orm);
  for (const [author, oldValue, newValue] of [
    [person, "planned", "active"],
    [agent, "active", "done"],
  ] as const) {
    await testTransactor(orm)((tx) =>
      records.trusted(tx).appendHistory(author, {
        recordType: "acme.example.Item",
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [{ recordId: other, changes: [{ field: "status", oldValue, newValue }] }],
      }),
    );
  }
  expect(await itemHistory(ben.browser, other)).toEqual({
    data: {
      recordHistory: {
        edges: [
          {
            node: {
              author: { kind: "CONNECTED_AGENT", email: "ben@example.com", name: "Ben Okafor" },
              changes: [{ field: "status", newValue: "done" }],
            },
          },
          {
            node: {
              author: { kind: "SIGNED_IN_USER", email: "ben@example.com", name: "Ben Okafor" },
              changes: [{ field: "status", newValue: "active" }],
            },
          },
        ],
      },
    },
  });
});

exampleTest(
  "Ben's change names him by his employee name when his stored name is empty",
  async ({ env }) => {
    const { orm, admin: ben, other } = await exampleItems(env);
    const response = await ben.browser.graphql("{ me { id email } }");
    const {
      data: { me },
    } = (await response.json()) as { data: { me: { id: string; email: string } } };
    await env.changeUserName(me.email, "");
    const person = PrincipalSecurityContext.user(
      {
        userId: me.id,
        email: me.email,
        isOwner: false,
        employeeId: ben.id,
        permissionProfiles: ["ADMIN"],
      },
      employeeDirectory(orm),
    );
    const records = recordsHandle(orm);
    await testTransactor(orm)((tx) =>
      records.trusted(tx).appendHistory(person, {
        recordType: "acme.example.Item",
        operation: "UPDATED",
        cause: { kind: "EDITED_DIRECTLY" },
        records: [
          {
            recordId: other,
            changes: [{ field: "status", oldValue: "planned", newValue: "active" }],
          },
        ],
      }),
    );

    const history = await itemHistory(ben.browser, other);

    expect(history).toMatchObject({
      data: {
        recordHistory: {
          edges: [
            {
              node: {
                author: { kind: "SIGNED_IN_USER", email: "ben@example.com", name: "Ben Okafor" },
              },
            },
          ],
        },
      },
    });
  },
);

exampleTest("Sam cannot open Ben's item page or read its history", async ({ env }) => {
  const { sam, other } = await exampleItems(env);
  expect(await appPage(sam.browser, "/items/I-2")).toBeNull();
  expect(await itemHistory(sam.browser, other)).toMatchObject({
    data: null,
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

test("includes the declared menu icon and returns null for older declarations", async () => {
  const env = await TestEnv.start({ modules: [reportsExample] });
  onTestFinished(() => env.stop());
  const { browser } = await env.signInAsOwner();

  const response = await browser.graphql("{ appMenu { path icon } }");

  expect(await response.json()).toMatchObject({
    data: {
      appMenu: expect.arrayContaining([
        { path: "/claims", icon: "receipt" },
        { path: "/assets", icon: null },
      ]) as unknown,
    },
  });
});

test("calls an app page action with a month string", async () => {
  const env = await TestEnv.start({ modules: [monthExample] });
  onTestFinished(() => env.stop());
  const { browser } = await env.signInAsOwner();
  expect(await appPage(browser, "/claims")).toMatchObject({
    specJson: { elements: { form: { props: { inputs: [{ name: "month", kind: "month" }] } } } },
  });
  const call = (month: string) =>
    browser.graphql(
      `mutation($input: AppPageCallInput!) {
      appPages { call(input: $input) {
        resultJson error { __typename ... on InvalidInputError { fields { field } } }
      } }
    }`,
      { input: { action: "acme.example.report", valuesJson: { month } } },
    );

  const valid = await call("2026-12");
  const invalid = await call("2026-13");

  expect(await valid.json()).toEqual({
    data: { appPages: { call: { resultJson: { month: "2026-12" }, error: null } } },
  });
  expect(await invalid.json()).toMatchObject({
    data: {
      appPages: {
        call: { error: { __typename: "InvalidInputError", fields: [{ field: "month" }] } },
      },
    },
  });
});

const claimsPage = {
  path: "/claims",
  frame: "app",
  catalog: "^0.1.7",
  spec: {
    root: "page",
    elements: { page: { type: "Page", props: { title: "Claims" }, children: [] } },
  },
} satisfies AppPageDeclaration;

const reportsExample = {
  migrations: exampleMigrations,
  definition: {
    ...exampleModule,
    create: (dependencies: Parameters<typeof exampleModule.create>[0]) => {
      const example = exampleModule.create(dependencies);
      const menu = { label: "Claims", position: 15, icon: "receipt" } as const;
      return { ...example, appPages: [...example.appPages, { ...claimsPage, menu }] };
    },
  },
};

const monthExample = {
  migrations: exampleMigrations,
  definition: {
    ...exampleModule,
    create: (dependencies: Parameters<typeof exampleModule.create>[0]) => {
      const example = exampleModule.create(dependencies);
      const save = example.pageActions["acme.example.saveItem"].params;
      const params = save
        .extend({ month: save.shape.reference.regex(/^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$/) })
        .pick({ month: true });
      const page = {
        ...claimsPage,
        spec: {
          root: "page",
          elements: {
            page: { type: "Page", props: { title: "Claims" }, children: ["form", "report"] },
            form: {
              type: "InputForm",
              props: {
                inputs: [{ name: "month", label: "Month", kind: "month", required: true }],
                state: { $bindState: "/report" },
              },
            },
            report: {
              type: "Button",
              props: { label: "Report", variant: "primary" },
              on: {
                press: {
                  action: "call",
                  params: {
                    name: "acme.example.report",
                    values: { month: { $state: "/report/month" } },
                  },
                },
              },
            },
          },
        },
      };
      return {
        ...example,
        appPages: [...example.appPages, page],
        pageActions: {
          ...example.pageActions,
          "acme.example.report": {
            params,
            run: (_ctx: unknown, _tx: unknown, input: { month: string }) =>
              Promise.resolve({ month: input.month }),
          },
        },
      };
    },
  },
};

async function itemHistory(browser: Browser, id: string) {
  const response = await browser.graphql(
    `query History($id: ID!) { recordHistory(recordType:"acme.example.Item",recordId:$id){edges{node{author{kind email name} changes{field newValue}}}} }`,
    { id },
  );
  return response.json();
}

async function appMenu(browser: Browser) {
  const response = await browser.graphql("{ appMenu { id path label position moduleId section } }");
  const body = (await response.json()) as { data: { appMenu: unknown[] } };
  expect(body).not.toHaveProperty("errors");
  return body.data.appMenu;
}

async function appPage(browser: Browser, path: string) {
  const response = await browser.graphql(
    "query($path: String!) { appPage(path: $path) { id moduleId specJson stateJson } }",
    { path },
  );
  const body = (await response.json()) as { data: { appPage: unknown } };
  expect(body).not.toHaveProperty("errors");
  return body.data.appPage;
}
