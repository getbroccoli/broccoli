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
import { liveBuildApprovals, sandboxesModule } from "./index";

test("a managed instance with release backups can release", async ({ orm, transact }) => {
  const settings = {
    deployment: {
      mode: "managed" as const,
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
  };
  const approvals = liveBuildApprovals(
    buildApprovalDependencies(orm, transact) as unknown as ModuleDependencies,
    settings,
    modulePackageCatalog,
    [],
  );
  const { resolvers } = sandboxesModule(settings, approvals, [], () =>
    Promise.resolve(new Map<string, string>()),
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
