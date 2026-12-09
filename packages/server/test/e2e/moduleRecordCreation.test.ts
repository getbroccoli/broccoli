import type { OptionalModule } from "@getbroccoli/api";
import { SDK_VERSION } from "@getbroccoli/sdk/module";

import { expect, signInEmployee, test, TestEnv } from "#test/support";

test("an admin can create a module record through its registered permission object", async () => {
  const env = await TestEnv.start({ modules: [depot] });
  try {
    await env.seed.owner();
    const admin = await signInEmployee(env, "Ben", ["ADMIN"]);
    const employee = await env.seed.employee();

    const response = await admin.browser.graphql(
      `query($id: ID!) { employee(id: $id) { canCreate(recordType: "acme.depot.Visit") } }`,
      { id: employee.id },
    );

    expect(await response.json()).toEqual({ data: { employee: { canCreate: "ALLOWED" } } });
  } finally {
    await env.stop();
  }
});

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    "acme.depot.Visit": true;
  }
}
declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    "acme.depot.visit": true;
  }
}

const depot: OptionalModule = {
  definition: {
    id: "acme.depot",
    version: "1.0.0",
    sdkRange: SDK_VERSION,
    dependsOn: [],
    create: () => ({
      name: "acme.depot",
      recordTypes: {
        "acme.depot.Visit": {
          graphqlType: "RecordRow",
          canonicalId: (id) => id,
          loadRecords: () => Promise.resolve(new Map()),
          subjectsOf: () => Promise.resolve(new Map()),
          permissions: { object: "acme.depot.visit", editableFields: [] },
        },
      },
      grants: [
        {
          profile: "ADMIN",
          key: "acme.depot.visit.create.all",
          object: "acme.depot.visit",
          actions: ["create"],
          scope: "all",
        },
      ],
    }),
  },
};
