import {
  buildApprovalDependencies,
  createGraphqlContext,
  expect,
  OWNER,
  test,
  testedBuild,
} from "#test/support";

import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import { modulePackageCatalog } from "../modulePackages";
import { sandboxesModule } from "./index";

test("a managed instance with release backups can release", async ({ orm, transact }) => {
  const { resolvers } = sandboxesModule(
    buildApprovalDependencies(orm, transact) as unknown as ModuleDependencies,
    {
      deployment: {
        mode: "managed",
        instanceId: "test-instance",
        accountsOrigin: "https://accounts.example.com",
        mailRelayUrl: "http://127.0.0.1:9",
      },
      release: testedBuild.release,
      releaseIdentity: testedBuild.releaseIdentity,
      releaseCapability: {
        refusal: () => Promise.resolve(null),
        readBackup: () => Promise.resolve(null),
        transact,
      },
      tasks: { listMyOpenTasksOnRecords: () => Promise.resolve(new Map()) },
    },
    modulePackageCatalog,
  );
  type Resolve = (parent: unknown, args: unknown, context: unknown) => unknown;
  const { Query, SandboxesOverview } = resolvers as unknown as {
    Query: { sandboxes: Resolve };
    SandboxesOverview: { releaseRefusal: Resolve };
  };
  const context = createGraphqlContext(OWNER);

  await expect(
    SandboxesOverview.releaseRefusal(Query.sandboxes({}, {}, context), {}, context),
  ).resolves.toBe(null);
});
