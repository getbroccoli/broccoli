import { EXAMPLE_PROFILES, expect, test } from "#test/support";

import { assembleProfiles } from "../domain";
import { readProfileDefinitions, readRemovedBuiltInGrants } from "./profileDefinitions";

/** The definitions with time off loaded, so Admin and Owner hold its declared operation. */
const WITH_TIME_OFF = assembleProfiles(
  [
    {
      // eslint-disable-next-line broccoli-modules/module-id -- the test declares a module manifest.
      id: "timeOff",
      permissions: {
        operations: [
          {
            key: "timeOff.MANAGE_SETTINGS",
            label: "Time off settings",
            description: "Change time off types and rules.",
          },
        ],
      },
    },
  ],
  [],
);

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

test("a custom profile gives a stored module operation", async ({ orm, seed }) => {
  const { key } = await seed.permissionProfile({ operations: ["timeOff.MANAGE_SETTINGS"] });

  const definitions = await readProfileDefinitions(orm, WITH_TIME_OFF);

  expect(definitions[key]?.operations).toEqual(["timeOff.MANAGE_SETTINGS"]);
});

test.for(["RESET_WORKSPACE", "DEVELOP_MODULES", "gone.MANAGE_X"])(
  "a custom profile gives nothing for a stored %s",
  async (operation, { orm, seed }) => {
    const { key } = await seed.permissionProfile({ operations: [operation] });

    const definitions = await readProfileDefinitions(orm, WITH_TIME_OFF);

    expect(definitions[key]?.operations).toEqual([]);
  },
);

test("a custom profile gives nothing for an operation of a module that is off", async ({
  orm,
  seed,
}) => {
  const { key } = await seed.permissionProfile({ operations: ["timeOff.MANAGE_SETTINGS"] });

  const definitions = await readProfileDefinitions(orm, EXAMPLE_PROFILES);

  expect(definitions[key]?.operations).toEqual([]);
});

test("an Admin row drops the operations it removes", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "ADMIN", operationsRemoved: ["MANAGE_PERMISSIONS"] });

  const definitions = await readProfileDefinitions(orm, WITH_TIME_OFF);

  expect(definitions.ADMIN?.operations).toEqual(
    WITH_TIME_OFF.ADMIN.operations.filter((operation) => operation !== "MANAGE_PERMISSIONS"),
  );
});

test("an Employee row gains the operations it adds", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "EMPLOYEE", operationsAdded: ["employees.MANAGE_TERMS"] });

  const definitions = await readProfileDefinitions(orm, WITH_TIME_OFF);

  expect(definitions.EMPLOYEE?.operations).toEqual(["employees.MANAGE_TERMS"]);
});

test("an Employee row cannot add an operation only the owner holds", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "EMPLOYEE", operationsAdded: ["RESET_WORKSPACE"] });

  const definitions = await readProfileDefinitions(orm, WITH_TIME_OFF);

  expect(definitions.EMPLOYEE?.operations).toEqual([]);
});

test("built-in rows that change no operations give code's operations", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "EMPLOYEE" });
  await seed.builtInProfile({ key: "ADMIN" });

  const definitions = await readProfileDefinitions(orm, WITH_TIME_OFF);

  expect(definitions.EMPLOYEE?.operations).toEqual(WITH_TIME_OFF.EMPLOYEE.operations);
  expect(definitions.ADMIN?.operations).toEqual(WITH_TIME_OFF.ADMIN.operations);
});

test("Owner keeps code's operations while Admin's are removed", async ({ orm, seed }) => {
  await seed.builtInProfile({ key: "ADMIN", operationsRemoved: ["MANAGE_PERMISSIONS"] });

  const definitions = await readProfileDefinitions(orm, WITH_TIME_OFF);

  expect(definitions.OWNER).toEqual(WITH_TIME_OFF.OWNER);
});

test("reads the code grants an Employee row removes, in code order", async ({ orm, seed }) => {
  await seed.builtInProfile({
    key: "EMPLOYEE",
    removed: ["time_off.delete.self", "employee.update.reports"],
  });

  const removed = await readRemovedBuiltInGrants(orm, EXAMPLE_PROFILES);

  expect(removed).toEqual(
    new Map([
      ["EMPLOYEE", [codeGrant("employee.update.reports"), codeGrant("time_off.delete.self")]],
    ]),
  );
});

test("reads no removed grants without a stored row", async ({ orm }) => {
  const removed = await readRemovedBuiltInGrants(orm, EXAMPLE_PROFILES);

  expect(removed.get("EMPLOYEE") ?? []).toEqual([]);
});

test.for([
  { row: "a deactivated row", active: false, removed: ["time_off.delete.self"] },
  { row: "a reset row", active: true, removed: [] },
  { row: "a row removing a key code has not", active: true, removed: ["employee.gone"] },
])("reads no removed grants from $row", async ({ active, removed }, { orm, seed }) => {
  await seed.builtInProfile({ key: "EMPLOYEE", active, removed });

  const grants = await readRemovedBuiltInGrants(orm, EXAMPLE_PROFILES);

  expect(grants.get("EMPLOYEE") ?? []).toEqual([]);
});

function codeGrant(key: string) {
  return EXAMPLE_PROFILES.EMPLOYEE.grants.find((grant) => grant.key === key);
}
