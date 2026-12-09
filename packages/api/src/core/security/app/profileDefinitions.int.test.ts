import { EXAMPLE_PROFILES, expect, test } from "#test/support";

import { readProfileDefinitions } from "./profileDefinitions";

test("returns the base definitions when no custom profile is stored", async ({ orm }) => {
  expect(await readProfileDefinitions(orm, EXAMPLE_PROFILES)).toEqual(EXAMPLE_PROFILES);
});

test("adds a stored custom profile beside the base definitions", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({
    label: "HR",
    description: "People team",
    grants: [{ object: "employee", actions: ["read"], scope: "all" }],
  });

  const definitions = await readProfileDefinitions(orm, EXAMPLE_PROFILES);

  expect(definitions[key]).toMatchObject({
    builtIn: false,
    label: "HR",
    description: "People team",
    operations: [],
    grants: [
      {
        key: expect.stringMatching(/^custom\./) as string,
        object: "employee",
        actions: ["read"],
        scope: "all",
      },
    ],
  });
  expect(definitions.EMPLOYEE).toEqual(EXAMPLE_PROFILES.EMPLOYEE);
  expect(definitions.ADMIN).toEqual(EXAMPLE_PROFILES.ADMIN);
  expect(definitions.OWNER).toEqual(EXAMPLE_PROFILES.OWNER);
  expect(definitions["example.DISPATCHER"]).toEqual(EXAMPLE_PROFILES["example.DISPATCHER"]);
});

test("leaves out a deactivated custom profile, so its holders get nothing from it", async ({
  orm,
  seed,
}) => {
  const { key } = await seed.permissionProfile({
    grants: [{ object: "employee", actions: ["read"], scope: "all" }],
    active: false,
  });

  expect(await readProfileDefinitions(orm, EXAMPLE_PROFILES)).not.toHaveProperty([key]);
});

test("an Employee row drops the grants it removes", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "EMPLOYEE", removed: ["employee.update.reports"] });

  const definitions = await readProfileDefinitions(orm, EXAMPLE_PROFILES);

  expect(definitions.EMPLOYEE).toEqual({
    ...EXAMPLE_PROFILES.EMPLOYEE,
    grants: EXAMPLE_PROFILES.EMPLOYEE.grants.filter(
      (grant) => grant.key !== "employee.update.reports",
    ),
  });
});

test("an Employee row adds its copies after code's grants", async ({ orm, seed }) => {
  const copy = {
    key: "custom.copy",
    object: "employee",
    actions: ["update" as const],
    scope: "all_reports" as const,
    fields: ["jobTitle"],
    replaces: "employee.update.reports",
  };
  await seed.builtInProfile({
    key: "EMPLOYEE",
    removed: ["employee.update.reports"],
    added: [copy],
  });

  const definitions = await readProfileDefinitions(orm, EXAMPLE_PROFILES);

  expect(definitions.EMPLOYEE?.grants.at(-1)).toEqual(copy);
});

test("an inactive Admin keeps its key with no grants and no operations", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "ADMIN", active: false });

  const definitions = await readProfileDefinitions(orm, EXAMPLE_PROFILES);

  expect(definitions.ADMIN).toMatchObject({ builtIn: true, grants: [], operations: [] });
});

test("Owner stays code's while Admin's grants are removed", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "ADMIN", removed: ["employee.manage.all"] });

  const definitions = await readProfileDefinitions(orm, EXAMPLE_PROFILES);

  expect(definitions.OWNER).toEqual(EXAMPLE_PROFILES.OWNER);
});

test("Owner stays code's while Admin is inactive", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "ADMIN", active: false });

  const definitions = await readProfileDefinitions(orm, EXAMPLE_PROFILES);

  expect(definitions.OWNER).toEqual(EXAMPLE_PROFILES.OWNER);
});
