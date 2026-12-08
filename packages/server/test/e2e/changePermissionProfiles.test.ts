import { expect, signInEmployee, test } from "#test/support";

const CREATE_PROFILE = `
  mutation CreateProfile($input: PermissionProfileCreateInput!) {
    permissions { createProfile(input: $input) { profile { key } error { __typename } } }
  }
`;

const CHANGE_PERMISSION_PROFILES = `
  mutation ChangePermissionProfiles($input: EmployeeChangePermissionProfilesInput!) {
    employees {
      changePermissionProfiles(input: $input) {
        employees { id permissionProfiles }
        historyLines { id }
        skipped { employee { id } reason }
        error { __typename }
      }
    }
  }
`;

const PROFILE_HOLDERS = `
  query ProfileHolders($key: ID!) {
    employees(filter: { permissionProfile: $key }, first: 50) {
      edges { node { id permissionProfileGiven(profile: $key) { occurredAt author { kind userId } } } }
    }
  }
`;

const EMPLOYEE_PROFILES = `
  query EmployeeProfiles($id: ID!) { employee(id: $id) { permissionProfiles } }
`;

test("an owner gives HR to Ana and Priya at once and HR's holders name the owner as giver", async ({
  env,
}) => {
  const { browser: owner, user } = await env.signInAsOwner();
  const created = await owner.graphql(CREATE_PROFILE, { input: { label: "HR" } });
  const createdBody = (await created.json()) as {
    data: { permissions: { createProfile: { profile: { key: string } } } };
  };
  const { key } = createdBody.data.permissions.createProfile.profile;
  const anaUser = await env.seed.user({ email: "ana@example.com" });
  const ana = await env.seed.employee({ firstName: "Ana", userId: anaUser.id });
  const priyaUser = await env.seed.user({ email: "priya@example.com" });
  const priya = await env.seed.employee({ firstName: "Priya", userId: priyaUser.id });

  const gave = await owner.graphql(CHANGE_PERMISSION_PROFILES, {
    input: { employeeIds: [ana.id, priya.id], give: [key], remove: [] },
  });
  expect(await gave.json()).toMatchObject({
    data: {
      employees: {
        changePermissionProfiles: {
          employees: expect.arrayContaining([
            { id: ana.id, permissionProfiles: ["EMPLOYEE", key] },
            { id: priya.id, permissionProfiles: ["EMPLOYEE", key] },
          ]) as unknown,
          historyLines: [
            { id: expect.any(String) as unknown },
            { id: expect.any(String) as unknown },
          ],
          skipped: [],
          error: null,
        },
      },
    },
  });

  const holders = await owner.graphql(PROFILE_HOLDERS, { key });
  const holdersBody = (await holders.json()) as {
    data: {
      employees: {
        edges: {
          node: { id: string; permissionProfileGiven: { author: { userId: string } } | null };
        }[];
      };
    };
  };
  const nodes = holdersBody.data.employees.edges.map(({ node }) => node);
  expect(nodes.map(({ id }) => id).sort()).toEqual([ana.id, priya.id].sort());
  for (const node of nodes) {
    expect(node.permissionProfileGiven).toMatchObject({
      occurredAt: expect.any(String) as unknown,
      author: { kind: "SIGNED_IN_USER", userId: user.id },
    });
  }
});

test("an employee changing permission profiles is refused FORBIDDEN and nothing changes", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  const ana = await signInEmployee(env, "Ana");
  const priya = await signInEmployee(env, "Priya");

  const response = await ana.browser.graphql(CHANGE_PERMISSION_PROFILES, {
    input: { employeeIds: [priya.id], give: ["ADMIN"], remove: [] },
  });

  expect(await response.json()).toMatchObject({ errors: [{ extensions: { code: "FORBIDDEN" } }] });
  const profiles = await owner.graphql(EMPLOYEE_PROFILES, { id: priya.id });
  expect(await profiles.json()).toMatchObject({
    data: { employee: { permissionProfiles: ["EMPLOYEE"] } },
  });
});
