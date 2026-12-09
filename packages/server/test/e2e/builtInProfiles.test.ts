import { EMPLOYEE_GRID, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT } from "@broccoli/api/testing";

import { type Browser, callMcpTool, expect, signInEmployee, test } from "#test/support";

const PROFILES = `{ permissionProfiles { profiles { key updatedAt grants { key } codeGrants { key } } } }`;

const SAVE_PROFILE = `
  mutation SaveProfile($input: PermissionProfileSaveInput!) {
    permissions { saveProfile(input: $input) { profile { key updatedAt } error { __typename } } }
  }
`;

const SET_PROFILE_ACTIVE = `
  mutation SetProfileActive($input: PermissionProfileSetActiveInput!) {
    permissions { setProfileActive(input: $input) { profile { key active } error { __typename } } }
  }
`;

const UPDATE_EMPLOYEE = `
  mutation UpdateEmployee($input: EmployeeUpdateInput!) {
    employees { update(input: $input) { employee { id jobTitle } error { __typename } } }
  }
`;

const CREATE_AGENT_TOKEN = `mutation Create($input: CreateAgentTokenInput!) {
  mcpAgents { createAgentToken(input: $input) { secret error { __typename } } }
}`;

const ME_OPERATIONS = `{ me { operations } }`;

test("lists code's grants beside Employee's effective grants", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();
  await saveEmployee(owner, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT);

  const employee = await listedEmployee(owner);

  expect(employee.grants.map(({ key }) => key)).not.toContain("employee.update.reports");
  expect(employee.codeGrants.map(({ key }) => key)).toContain("employee.update.reports");
});

test("Employee without All reports Edit stops Ana changing Carl's job title", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana");
  const ben = await env.seed.employee({ firstName: "Ben" });
  const carl = await env.seed.employee({ firstName: "Carl" });
  await env.seed.manager(ben.id, ana.id);
  await env.seed.manager(carl.id, ben.id);
  await saveEmployee(owner, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT);

  const refused = await ana.browser.graphql(UPDATE_EMPLOYEE, {
    input: { id: carl.id, jobTitle: "Lead" },
  });

  expect(await refused.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
});

test("Reset to built-in lets Ana change Carl's job title again", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana");
  const carl = await env.seed.employee({ firstName: "Carl" });
  await env.seed.manager(carl.id, ana.id);
  await saveEmployee(owner, EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT);
  await saveEmployee(owner, EMPLOYEE_GRID);

  const changed = await ana.browser.graphql(UPDATE_EMPLOYEE, {
    input: { id: carl.id, jobTitle: "Lead" },
  });

  expect(await changed.json()).toMatchObject({
    data: { employees: { update: { employee: { jobTitle: "Lead" }, error: null } } },
  });
});

test("deactivating Admin removes MANAGE_PERMISSIONS from a holder's next request", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana", ["ADMIN"]);
  expect(await operationsOf(ana.browser)).toContain("MANAGE_PERMISSIONS");

  await owner.graphql(SET_PROFILE_ACTIVE, { input: { key: "ADMIN", active: false } });

  expect(await operationsOf(ana.browser)).not.toContain("MANAGE_PERMISSIONS");
});

test("activating Admin gives a holder MANAGE_PERMISSIONS back", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana", ["ADMIN"]);
  await owner.graphql(SET_PROFILE_ACTIVE, { input: { key: "ADMIN", active: false } });

  await owner.graphql(SET_PROFILE_ACTIVE, { input: { key: "ADMIN", active: true } });

  expect(await operationsOf(ana.browser)).toContain("MANAGE_PERMISSIONS");
});

test("an agent acts with Employee's saved grants", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana");
  await env.seed.employee({ firstName: "Dan" });
  await saveEmployee(
    owner,
    EMPLOYEE_GRID.filter((grant) => !(grant.object === "employee" && grant.scope === "all")),
  );
  const created = await ana.browser.graphql(CREATE_AGENT_TOKEN, {
    input: { name: "Factory", access: "READ_ONLY", modules: ["employees"] },
  });
  const { data } = (await created.json()) as {
    data: { mcpAgents: { createAgentToken: { secret: string } } };
  };

  const found = await callMcpTool(env, data.mcpAgents.createAgentToken.secret, "find_people", {
    query: "Dan",
  });

  expect(await found.json()).toMatchObject({
    result: { isError: true, _meta: { "broccoli/errorCode": "FORBIDDEN" } },
  });
});

async function listedEmployee(owner: Browser) {
  const response = await owner.graphql(PROFILES);
  const { data } = (await response.json()) as {
    data: {
      permissionProfiles: {
        profiles: {
          key: string;
          updatedAt: string;
          grants: { key: string }[];
          codeGrants: { key: string }[];
        }[];
      };
    };
  };
  return data.permissionProfiles.profiles.find(({ key }) => key === "EMPLOYEE")!;
}

async function saveEmployee(owner: Browser, grants: readonly object[]) {
  const { updatedAt } = await listedEmployee(owner);
  const response = await owner.graphql(SAVE_PROFILE, {
    input: { key: "EMPLOYEE", updatedAt, label: "Employee", grants },
  });
  expect(await response.json()).toMatchObject({
    data: { permissions: { saveProfile: { error: null } } },
  });
}

async function operationsOf(browser: Browser): Promise<string[]> {
  const response = await browser.graphql(ME_OPERATIONS);
  const { data } = (await response.json()) as { data: { me: { operations: string[] } } };
  return data.me.operations;
}
