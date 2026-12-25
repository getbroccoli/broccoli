import { TestEnv } from "@getbroccoli/api/testing";
import { exampleMigrations, exampleModule } from "@getbroccoli/module-example";
import { seedItem } from "@getbroccoli/module-example/testing";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import { onTestFinished } from "vitest";

import {
  type Browser,
  databaseFor,
  expect,
  ITEM_TYPE,
  PNG,
  REQUEST_TIME_OFF,
  setUpRequests,
  signInEmployee,
  sseMessages,
  test,
} from "#test/support";
// eslint-disable-next-line broccoliImports/import-rules -- Read the item by id through the shared approval page fixture.
import { approvalExample } from "../support/example";

const SET_MANAGERS = `mutation SetManagers($input: EmployeeSetManagersInput!) {
  employees { setManagers(input: $input) { error { __typename } } }
}`;

const CHANGE_PERMISSION_PROFILES = `mutation Change($input: EmployeeChangePermissionProfilesInput!) {
  employees { changePermissionProfiles(input: $input) { error { __typename } } }
}`;

const deletingExample = {
  migrations: exampleMigrations,
  definition: {
    ...exampleModule,
    create: (dependencies: Parameters<typeof exampleModule.create>[0]) => {
      const example = exampleModule.create(dependencies);
      return {
        ...example,
        pageActions: {
          ...example.pageActions,
          "acme.example.deleteItem": {
            params: example.pageActions["acme.example.shareItem"].params,
            run: (ctx, tx, { itemId }) =>
              dependencies.records.delete(ctx, tx, { recordType: ITEM_TYPE, recordId: itemId }),
          } satisfies PageActionRegistration<{ itemId: string }>,
        },
      };
    },
  },
};

test("a change reaches every tab whose user reads the record, except the tab that made it", async ({
  env,
}) => {
  const { amira, rachel, input } = await setUpRequests(env);
  const carl = await signInEmployee(env, "Carl");
  const saving = await openTab(amira.browser, "amira-1");
  const other = await openTab(amira.browser, "amira-2");
  const manager = await openTab(rachel.browser, "rachel");
  const colleague = await openTab(carl.browser, "carl");
  try {
    const id = await requestTimeOff(amira.browser, "amira-1", input);

    // The request's approval task comes in the same message.
    const message = {
      type: "records.changed",
      records: expect.arrayContaining([{ type: "time_off", id, operation: "CREATED" }]) as unknown,
    };
    expect(JSON.parse((await other.next())!)).toEqual(message);
    expect(JSON.parse((await manager.next())!)).toEqual(message);
    expect(await saving.next(300)).toBeNull();
    expect(await colleague.next(300)).toBeNull();
  } finally {
    await Promise.all([saving, other, manager, colleague].map((tab) => tab.cancel()));
  }
});

test("a photo upload reaches every tab except the one that made it", async ({ env }) => {
  const { amira } = await setUpRequests(env);
  const uploading = await openTab(amira.browser, "amira-1");
  const other = await openTab(amira.browser, "amira-2");
  try {
    const uploaded = await amira.browser.put(`/api/employees/${amira.id}/avatar`, PNG, {
      "x-broccoli-tab": "amira-1",
    });

    expect(uploaded.status).toBe(200);
    expect(JSON.parse((await other.next())!)).toEqual({
      type: "records.changed",
      records: [{ type: "employee", id: amira.id, operation: "UPDATED" }],
    });
    expect(await uploading.next(300)).toBeNull();
  } finally {
    await Promise.all([uploading, other].map((tab) => tab.cancel()));
  }
});

test("a former manager's tab no longer hears of their former report's changes", async ({ env }) => {
  const { amira, rachel, input } = await setUpRequests(env);
  const { browser: owner } = await signInEmployee(env, "Olivia", ["ADMIN"]);
  const formerManager = await openTab(rachel.browser, "rachel");
  try {
    const moved = await graphqlFromTab(owner, "owner", SET_MANAGERS, {
      input: { employeeIds: [amira.id], managerId: null },
    });
    expect(await moved.json()).toEqual({
      data: { employees: { setManagers: { error: null } } },
    });
    expect(await formerManager.next()).toMatch(/"type":"employee"/);

    await requestTimeOff(amira.browser, "amira", input);

    expect(await formerManager.next(300)).toBeNull();
  } finally {
    await formerManager.cancel();
  }
});

test("an unshared deletion nudges its former assignee's tab and keeps its history private", async () => {
  const env = await TestEnv.start({ modules: [deletingExample] });
  onTestFinished(() => env.stop());
  const { browser: owner } = await env.signInAsOwner();
  const assignee = await signInEmployee(env, "Sam", ["acme.example.ITEM_OWNER"]);
  const colleague = await signInEmployee(env, "Carl");
  const orm = databaseFor(env);
  const id = await seedItem(orm, {
    reference: "Private",
    assigneeId: assignee.id,
    shared: "false",
  });
  const marker = await seedItem(orm, { reference: "Shared", assigneeId: null, shared: "true" });
  const run = `mutation($input: AppPageCallInput!) {
    appPages { call(input: $input) { error { __typename } } }
  }`;
  const assigneeTab = await openTab(assignee.browser, "assignee-reader");
  const colleagueTab = await openTab(colleague.browser, "colleague");
  try {
    const deleted = await graphqlFromTab(assignee.browser, "assignee-writer", run, {
      input: { action: "acme.example.deleteItem", valuesJson: { itemId: id } },
    });
    expect(await deleted.json()).toEqual({ data: { appPages: { call: { error: null } } } });
    // Both tabs can read this later nudge, which bounds the check for the private one.
    const saved = await graphqlFromTab(owner, "owner", run, {
      input: { action: "acme.example.updateItem", valuesJson: { itemId: marker, points: 3 } },
    });
    expect(await saved.json()).toEqual({ data: { appPages: { call: { error: null } } } });

    expect.soft(JSON.parse((await assigneeTab.next()) ?? "null")).toEqual({
      type: "records.changed",
      records: [{ type: ITEM_TYPE, id, operation: "DELETED" }],
    });
    expect.soft(JSON.parse((await colleagueTab.next()) ?? "null")).toEqual({
      type: "records.changed",
      records: [{ type: ITEM_TYPE, id: marker, operation: "UPDATED" }],
    });

    const history = `query($id: ID!) {
      recordHistory(recordType: "acme.example.Item", recordId: $id) { edges { node { operation } } }
    }`;
    expect(await (await assignee.browser.graphql(history, { id })).json()).toMatchObject({
      data: null,
      errors: [{ extensions: { code: "FORBIDDEN" } }],
    });
    expect(await (await owner.graphql(history, { id })).json()).toMatchObject({
      data: { recordHistory: { edges: [{ node: { operation: "DELETED" } }] } },
    });
  } finally {
    await Promise.all([assigneeTab.cancel(), colleagueTab.cancel()]);
  }
});

test("a save of more than a hundred records sends each tab one message naming their type", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const employeeIds: string[] = [];
  for (let index = 0; index < 101; index += 1) {
    const user = await env.seed.user({ email: `person${index}@example.com` });
    employeeIds.push((await env.seed.employee({ userId: user.id })).id);
  }
  const other = await openTab(owner, "owner-2");
  try {
    const gave = await graphqlFromTab(owner, "owner-1", CHANGE_PERMISSION_PROFILES, {
      input: { employeeIds, give: ["ADMIN"], remove: [] },
    });
    expect(await gave.json()).toEqual({
      data: { employees: { changePermissionProfiles: { error: null } } },
    });

    expect(await other.next()).toBe('{"type":"records.changed","records":[{"type":"employee"}]}');
    expect(await other.next(300)).toBeNull();
  } finally {
    await other.cancel();
  }
});

test("a change of a person's permission profiles tells their tabs to read the session again", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana");
  const tab = await openTab(ana.browser, "ana");
  try {
    await graphqlFromTab(owner, "owner", CHANGE_PERMISSION_PROFILES, {
      input: { employeeIds: [ana.id], give: ["ADMIN"], remove: [] },
    });

    expect(await tab.next()).toBe('{"type":"session.changed"}');
    expect(await tab.next(300)).toBeNull();
  } finally {
    await tab.cancel();
  }
});

test("a nudge leaves a session due for renewal for the tab's own next request to renew", async ({
  env,
}) => {
  const { amira, rachel, input } = await setUpRequests(env);
  const tab = await openTab(rachel.browser, "rachel");
  try {
    await env.expireSessionsIn(5);

    await requestTimeOff(amira.browser, "amira", input);
    expect(await tab.next()).toContain('"type":"records.changed"');
    const response = await rachel.browser.graphql("{ me { id } }");

    const cookie = response.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith("better-auth.session_token="));
    expect(cookie).toContain("Max-Age=604800");
  } finally {
    await tab.cancel();
  }
});

test("can read the changed record through the open app page after a streamed nudge", async () => {
  const env = await TestEnv.start({ modules: [approvalExample] });
  onTestFinished(() => env.stop());
  await env.seed.owner();
  const megan = await signInEmployee(env, "Megan");
  const aisha = await signInEmployee(env, "Aisha", ["ADMIN"]);
  const id = await seedItem(databaseFor(env), { reference: "I-2", assigneeId: megan.id });
  const page = "query($path: String!) { appPage(path: $path) { stateJson } }";
  const address = { path: "/approval-items/" + encodeURIComponent(id) };
  expect(await (await megan.browser.graphql(page, address)).json()).toMatchObject({
    data: { appPage: { stateJson: { route: { item: { id, title: "I-2" } } } } },
  });
  const tab = await openTab(megan.browser, "megan");
  try {
    const saved = await graphqlFromTab(
      aisha.browser,
      "aisha",
      `mutation($input: AppPageCallInput!) {
        appPages { call(input: $input) { error { __typename } } }
      }`,
      {
        input: {
          action: "acme.example.saveItem",
          valuesJson: {
            itemId: id,
            reference: "I-3",
            status: "planned",
            points: null,
            notes: null,
          },
        },
      },
    );
    expect(await saved.json()).toEqual({ data: { appPages: { call: { error: null } } } });
    const nudge: unknown = JSON.parse((await tab.next())!);

    expect(nudge).toMatchObject({
      records: expect.arrayContaining([
        { type: "acme.example.Item", id, operation: "UPDATED" },
      ]) as unknown,
    });
    expect(await (await megan.browser.graphql(page, address)).json()).toMatchObject({
      data: { appPage: { stateJson: { route: { item: { id, title: "I-3" } } } } },
    });
  } finally {
    await tab.cancel();
  }
});

/** Opens the live stream of one browser tab. */
async function openTab(browser: Browser, tab: string) {
  const response = await browser.get(`/api/live?tab=${tab}`);
  expect(response.status).toBe(200);
  return sseMessages(response);
}

/** Calls GraphQL from one browser tab. */
function graphqlFromTab(
  browser: Browser,
  tab: string,
  query: string,
  variables: Record<string, unknown>,
) {
  return browser.post("/api/graphql", { query, variables }, { "x-broccoli-tab": tab });
}

async function requestTimeOff(browser: Browser, tab: string, input: Record<string, unknown>) {
  const response = await graphqlFromTab(browser, tab, REQUEST_TIME_OFF, { input });
  const body = (await response.json()) as {
    data: { timeOff: { requestTimeOff: { timeOff: { id: string } } } };
  };
  return body.data.timeOff.requestTimeOff.timeOff.id;
}
