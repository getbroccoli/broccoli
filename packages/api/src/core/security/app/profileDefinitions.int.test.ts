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
