import { onTestFinished } from "vitest";

import {
  EXAMPLE_NATIONAL_INSURANCE,
  exampleFieldsModule,
  expect,
  optionalModules,
  TEST_OWNER,
  test,
  TestEnv,
} from "#test/support";

test("answers viewing a sensitive field no grant names as refused for being sensitive", async () => {
  const env = await startWithNationalInsurance();
  const { browser } = await env.signInAsOwner();
  const { ana } = await seedAna(env);
  const ben = await env.seed.employee({ firstName: "Ben" });
  await env.seed.manager(ben.id, ana.id);

  const response = await browser.graphql(PERMISSION_CHECK, {
    input: { personId: ana.id, action: "read", object: "employee", field: NI, subjectId: ben.id },
  });

  expect(await response.json()).toEqual({
    data: {
      permissionCheck: {
        allowed: false,
        reason: "REFUSED_SENSITIVE_FIELD_NOT_NAMED",
        profile: null,
        scopes: [],
        removedGrant: null,
      },
    },
  });
});

test("answers viewing a sensitive field as allowed once a reaching grant names it", async () => {
  const env = await startWithNationalInsurance();
  const { browser } = await env.signInAsOwner();
  const { key } = await env.seed.permissionProfile({
    label: "HR",
    grants: [
      { object: "employee", actions: ["read"], scope: "direct_reports", sensitiveFields: [NI] },
    ],
  });
  const { ana } = await seedAna(env, [key]);
  const ben = await env.seed.employee({ firstName: "Ben" });
  await env.seed.manager(ben.id, ana.id);

  const response = await browser.graphql(PERMISSION_CHECK, {
    input: { personId: ana.id, action: "read", object: "employee", field: NI, subjectId: ben.id },
  });

  expect(await response.json()).toEqual({
    data: {
      permissionCheck: {
        allowed: true,
        reason: "ALLOWED_BY_GRANT",
        profile: key,
        scopes: ["direct_reports"],
        removedGrant: null,
      },
    },
  });
});

test("answers no permission check to a caller without Manage permissions", async ({ env }) => {
  await env.seed.owner();
  const { ana, credentials } = await seedAna(env);
  const { browser } = await env.signIn(credentials);

  const response = await browser.graphql(PERMISSION_CHECK, {
    input: { personId: ana.id, action: "read", object: "employee", subjectId: ana.id },
  });

  expect(await response.json()).toEqual({ data: { permissionCheck: null } });
});

const NI = EXAMPLE_NATIONAL_INSURANCE.id;

const PERMISSION_CHECK = `query PermissionCheck($input: PermissionCheckInput!) {
  permissionCheck(input: $input) { allowed reason profile scopes removedGrant }
}`;

async function startWithNationalInsurance() {
  const env = await TestEnv.start({
    modules: [
      ...optionalModules({ timeOff: true }),
      exampleFieldsModule([EXAMPLE_NATIONAL_INSURANCE]),
    ],
  });
  onTestFinished(() => env.stop());
  return env;
}

async function seedAna(env: TestEnv, permissionProfiles: string[] = []) {
  const credentials = { email: "ana@example.com", password: TEST_OWNER.password };
  const user = await env.seed.user({ ...credentials, permissionProfiles });
  const ana = await env.seed.employee({ firstName: "Ana", userId: user.id });
  return { ana, credentials };
}
