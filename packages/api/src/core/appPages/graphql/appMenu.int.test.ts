import { readFileSync } from "node:fs";
import { ApolloServer } from "@apollo/server";
import type { Transact } from "@getbroccoli/sdk/db";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { assert, onTestFinished } from "vitest";

import {
  assembleProfiles,
  checkAppPages,
  createAppPageService,
  createGraphqlContext,
  createLogger,
  createRecordPortService,
  expect,
  fleet,
  signedIn,
  test,
} from "#test/support";
import { createResolvers } from "./resolvers";

const jobsPage = {
  path: "/jobs",
  frame: "app",
  menu: { label: "Jobs", position: 10 },
  catalog: "^0.1.5",
  spec: {
    root: "page",
    elements: { page: { type: "Page", props: { title: "Jobs" }, children: [] } },
  },
} satisfies AppPageDeclaration;

const onboardingPage = {
  path: "/onboarding",
  frame: "app",
  menu: { label: "Onboarding", position: 20, section: "MANAGEMENT", requiresProfile: "HR" },
  catalog: "^0.1.5",
  spec: {
    root: "page",
    elements: { page: { type: "Page", props: { title: "Onboarding" }, children: [] } },
  },
} satisfies AppPageDeclaration;

const fleetModule = {
  ...fleet({ processes: [], pages: [] }),
  permissions: {
    profiles: [
      {
        key: "acme.fleet.HR",
        label: "HR",
        description: "Sees the onboarding page.",
        grants: [],
      },
    ],
  },
  appPages: [jobsPage, onboardingPage],
};

const definitions = assembleProfiles(
  [{ id: "acme.fleet", objects: [], permissions: fleetModule.permissions }],
  [],
);

test("lists a gated menu entry for a caller holding the module profile", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee({ firstName: "Priya", lastName: "Shah" });
  const caller = signedIn(orm, {
    employeeId: employee.id,
    profiles: ["EMPLOYEE", "acme.fleet.HR"],
    definitions,
  });

  const entries = await appMenuEntries(transact, caller);

  expect(entries).toEqual([
    { path: "/jobs", section: "MAIN" },
    { path: "/onboarding", section: "MANAGEMENT" },
  ]);
});

test("omits a gated menu entry for a caller with only EMPLOYEE", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee({ firstName: "Sam", lastName: "Turner" });
  const caller = signedIn(orm, {
    employeeId: employee.id,
    profiles: ["EMPLOYEE"],
    definitions,
  });

  const entries = await appMenuEntries(transact, caller);

  expect(entries).toEqual([{ path: "/jobs", section: "MAIN" }]);
});

test("omits a gated menu entry for an ADMIN without the module profile", async ({
  orm,
  seed,
  transact,
}) => {
  const employee = await seed.employee({ firstName: "Ben", lastName: "Okafor" });
  const caller = signedIn(orm, {
    employeeId: employee.id,
    profiles: ["EMPLOYEE", "ADMIN"],
    definitions,
  });

  const entries = await appMenuEntries(transact, caller);

  expect(entries).toEqual([{ path: "/jobs", section: "MAIN" }]);
});

test.for([
  { who: "an employee", profiles: ["EMPLOYEE"] },
  { who: "an admin", profiles: ["EMPLOYEE", "ADMIN"] },
])("lists an ungated menu entry for $who", async ({ profiles }, { orm, seed, transact }) => {
  const employee = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const caller = signedIn(orm, { employeeId: employee.id, profiles, definitions });

  const entries = await appMenuEntries(transact, caller);

  expect(entries).toContainEqual({ path: "/jobs", section: "MAIN" });
});

async function appMenuEntries(transact: Transact, caller: SecurityContext) {
  const server = new ApolloServer<GraphqlContext>({
    typeDefs: readFileSync(new URL("../../../../schema.gen.graphql", import.meta.url), "utf8"),
    resolvers: createResolvers(
      createAppPageService({
        pages: checkAppPages([fleetModule]),
        actions: {},
        records: createRecordPortService({}),
        transact,
        logger: createLogger("silent"),
      }),
    ),
  });
  onTestFinished(() => server.stop());
  const result = await server.executeOperation(
    { query: "{ appMenu { path section } }" },
    { contextValue: createGraphqlContext(caller) },
  );
  assert(result.body.kind === "single");
  expect(result.body.singleResult.errors).toBeUndefined();
  const data = result.body.singleResult.data as
    { appMenu: { path: string; section: string }[] } | null | undefined;
  return data?.appMenu ?? [];
}
