import { expect, TEST_OWNER, test } from "#test/support";

const query = "{ me { id email isOwner permissionProfiles operations } }";

test("tells the web app a self-hosted instance signs in with a password", async ({ env }) => {
  const response = await env.browser().graphql("{ setup { mode } }");

  expect(await response.json()).toEqual({ data: { setup: { mode: "SELF_HOSTED" } } });
});

test("returns no current user without a session", async ({ env }) => {
  const response = await env.browser().graphql(query);

  expect(await response.json()).toEqual({ data: { me: null } });
});

test("returns the signed-in owner as the current user", async ({ env }) => {
  const { browser, user } = await env.signInAsOwner();

  const response = await browser.graphql(query);

  expect(await response.json()).toEqual({
    data: {
      me: {
        id: user.id,
        email: TEST_OWNER.email,
        isOwner: true,
        permissionProfiles: ["EMPLOYEE", "OWNER"],
        operations: [
          "MANAGE_WORKSPACE",
          "MANAGE_PERMISSIONS",
          "MANAGE_MODULE_OPTIONS",
          "MANAGE_LABELS",
          "APPROVE_FOR_OTHERS",
          "TURN_MODULES_ON_AND_OFF",
          "employees.MANAGE_TERMS",
          "documents.MANAGE_CATEGORIES",
          "timeOff.MANAGE_SETTINGS",
          "expenses.MANAGE_SETTINGS",
          "inventory.MANAGE_CATEGORIES",
          "RESET_WORKSPACE",
          "DEVELOP_MODULES",
        ],
      },
    },
  });
});

test("returns a signed-in non-owner without owner authority", async ({ env }) => {
  const { browser, user } = await env.signInAsOwner();
  await env.seed.owner({ email: "another.owner@example.com" });

  const response = await browser.graphql(query);

  expect(await response.json()).toEqual({
    data: {
      me: {
        id: user.id,
        email: TEST_OWNER.email,
        isOwner: false,
        permissionProfiles: ["EMPLOYEE"],
        operations: [],
      },
    },
  });
});

test("returns the updated email after the owner's email changes", async ({ env }) => {
  const { browser, user } = await env.signInAsOwner();
  const email = "updated.owner@example.com";
  await env.changeUserEmail(user.id, email);

  const response = await browser.graphql("{ me { email } }");

  expect(await response.json()).toEqual({ data: { me: { email } } });
});

test("reports that a signed-in password owner has a password", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  const response = await browser.graphql("{ me { hasPassword } }");

  expect(await response.json()).toEqual({ data: { me: { hasPassword: true } } });
});

test("reports no password for a signed-in user with no account", async ({ env }) => {
  const { browser } = await env.startDemo();

  const response = await browser.graphql("{ me { hasPassword } }");

  expect(await response.json()).toEqual({ data: { me: { hasPassword: false } } });
});

test("returns no current user after logout", async ({ env }) => {
  const { browser } = await env.signInAsOwner();

  await browser.post("/api/auth/sign-out", {});
  const response = await browser.graphql(query);

  expect(await response.json()).toEqual({ data: { me: null } });
});

test("returns an admin's profiles and workspace operation", async ({ env }) => {
  await env.seed.owner();
  const credentials = { email: "admin@example.com", password: TEST_OWNER.password };
  const user = await env.seed.user({ ...credentials, permissionProfiles: ["ADMIN"] });
  const { browser } = await env.signIn(credentials);

  const response = await browser.graphql(query);

  expect(await response.json()).toEqual({
    data: {
      me: {
        id: user.id,
        email: user.email,
        isOwner: false,
        permissionProfiles: ["EMPLOYEE", "ADMIN"],
        operations: [
          "MANAGE_WORKSPACE",
          "MANAGE_PERMISSIONS",
          "MANAGE_MODULE_OPTIONS",
          "MANAGE_LABELS",
          "APPROVE_FOR_OTHERS",
          "TURN_MODULES_ON_AND_OFF",
          "employees.MANAGE_TERMS",
          "documents.MANAGE_CATEGORIES",
          "timeOff.MANAGE_SETTINGS",
          "expenses.MANAGE_SETTINGS",
          "inventory.MANAGE_CATEGORIES",
        ],
      },
    },
  });
});

test("returns a joined employee's profiles without workspace operations", async ({ env }) => {
  await env.seed.owner();
  const credentials = { email: "employee@example.com", password: TEST_OWNER.password };
  const user = await env.seed.user(credentials);
  await env.seed.employee({ userId: user.id });
  const { browser } = await env.signIn(credentials);

  const response = await browser.graphql(query);

  expect(await response.json()).toEqual({
    data: {
      me: {
        id: user.id,
        email: user.email,
        isOwner: false,
        permissionProfiles: ["EMPLOYEE"],
        operations: [],
      },
    },
  });
});
