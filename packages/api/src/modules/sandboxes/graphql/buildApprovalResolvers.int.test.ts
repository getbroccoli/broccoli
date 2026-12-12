import { readFileSync } from "node:fs";
import { ApolloServer } from "@apollo/server";
import { unwrapResolverError } from "@apollo/server/errors";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import { assert, onTestFinished } from "vitest";

import {
  ADMIN,
  availableReleaseCapability,
  claimFreshPackageRun,
  confirmedBuild,
  createGraphqlContext,
  demoSandbox,
  expect,
  type SandboxLive,
  sandboxTest as test,
  seedBuildApproval,
  startPackageRun,
  storeExamplePackage,
  SYSTEM,
  testLiveImage,
} from "#test/support";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- Exercise two published versions of Example with its test packager.
import { buildExampleVersion } from "../../../../../module-example/test/support/buildExampleVersion";
import { createBuildApprovals } from "../../../core/sandboxes";
import { buildApprovalResolvers } from "./buildApprovalResolvers";
import { createResolvers } from "./resolvers";

test("maps a changed preview to SandboxPreviewChangedError", async ({ live }) => {
  const { releaseIdentity } = testLiveImage;
  const { claim, control, receipt } = await claimFreshPackageRun(live, releaseIdentity);
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity });
  const { SandboxMutations } = buildApprovalResolvers(
    createBuildApprovals({
      ...live.dependencies,
      releaseIdentity,
      releaseCapability: availableReleaseCapability(live.dependencies.transact),
    }),
  );
  const input = {
    sandboxId: claim.sandboxId,
    runId: claim.id,
    buildDigest: "sha256:" + "f".repeat(64),
  };

  const payload = await SandboxMutations.publishVersion(
    undefined,
    { input },
    createGraphqlContext(live.owner),
  );

  expect(payload).toMatchObject({ error: { __typename: "SandboxPreviewChangedError" } });
  expect(payload.attempt).toBeFalsy();
});

test.for(["an agent", "a non-owner"] as const)(
  "rejects the publish overview for %s",
  async (caller, { live }) => {
    const refusals: unknown[] = [];
    const server = approvalGraphql(live, refusals);
    const contextValue = createGraphqlContext(caller === "an agent" ? live.agent : ADMIN);

    const result = await server.executeOperation(
      {
        query: `{ sandboxes {
        preview { id }
        lastPublishAttempt { id }
        publishAttempts(first: 1) { edges { node { id } } }
      } }`,
      },
      { contextValue },
    );

    assert(result.body.kind === "single");
    expect(result.body.singleResult.data).toBeNull();
    expect(refusals).not.toHaveLength(0);
    for (const refusal of refusals) expect(refusal).toMatchObject({ code: "FORBIDDEN" });
  },
);

test("shows the current run's starting database in the preview", async ({ live }) => {
  const { runId: previousRunId, service } = await startPackageRun(
    live,
    testLiveImage.releaseIdentity,
  );
  await service.prepareRun(SYSTEM, previousRunId);
  const { runId } = await service.start(live.agent, demoSandbox);

  const result = await approvalGraphql(live).executeOperation(
    { query: "{ sandboxes { preview { runId startingDatabase } } }" },
    { contextValue: createGraphqlContext(live.owner) },
  );

  assert(result.body.kind === "single");
  expect(result.body.singleResult.errors).toBeUndefined();
  expect(result.body.singleResult.data).toEqual({
    sandboxes: { preview: { runId, startingDatabase: "KEPT_DATABASE" } },
  });
});

test("keeps the agent's ready note on the attempt when the owner requests publish", async ({
  live,
}) => {
  const { releaseIdentity } = testLiveImage;
  const { claim, control, receipt, service } = await claimFreshPackageRun(live, releaseIdentity);
  await control.acknowledgeMigration(SYSTEM, claim.credential, receipt);
  await control.reportRunState(SYSTEM, claim.credential, { state: "READY", releaseIdentity });
  const note = "Adds expense approvals.";
  const input = { sandboxId: claim.sandboxId, runId: claim.id, buildDigest: receipt.buildDigest };
  await live.dependencies.transact((tx) =>
    service.requestReview(live.agent, tx, { sandboxId: input.sandboxId, note }),
  );
  const approvals = createBuildApprovals({
    ...live.dependencies,
    ...testLiveImage,
    releaseCapability: availableReleaseCapability(live.dependencies.transact),
  });

  await approvals.publishVersion(live.owner, input);
  const result = await approvalGraphql(live).executeOperation(
    {
      query: `{ sandboxes {
        lastPublishAttempt { note }
        publishAttempts(first: 1) { edges { node { note } } }
      } }`,
    },
    { contextValue: createGraphqlContext(live.owner) },
  );

  expect((await approvals.releaseReadback(live.owner)).attempt).toMatchObject({ note });
  assert(result.body.kind === "single");
  expect(result.body.singleResult.errors).toBeUndefined();
  expect(result.body.singleResult.data).toEqual({
    sandboxes: {
      lastPublishAttempt: { note },
      publishAttempts: { edges: [{ node: { note } }] },
    },
  });
});

test("shows the live version of the preview's module", async ({ live, orm }) => {
  const liveVersion = "0.0.9";
  using previous = buildExampleVersion({ version: liveVersion });
  await storeExamplePackage(orm, live, {
    bytes: readFileSync(previous.path),
    digest: previous.digest,
    version: liveVersion,
  });
  await seedBuildApproval(orm, [previous.digest], { ...confirmedBuild(), version: liveVersion });
  await startPackageRun(live, testLiveImage.releaseIdentity);

  const result = await approvalGraphql(live).executeOperation(
    { query: "{ sandboxes { preview { module version liveVersion } } }" },
    { contextValue: createGraphqlContext(live.owner) },
  );

  assert(result.body.kind === "single");
  expect(result.body.singleResult.errors).toBeUndefined();
  expect(result.body.singleResult.data).toEqual({
    sandboxes: { preview: { module: "acme.example", version: "0.1.0", liveVersion } },
  });
});

test("shows no live version for a module live lacks", async ({ live }) => {
  await startPackageRun(live, testLiveImage.releaseIdentity);

  const result = await approvalGraphql(live).executeOperation(
    { query: "{ sandboxes { preview { module version liveVersion } } }" },
    { contextValue: createGraphqlContext(live.owner) },
  );

  assert(result.body.kind === "single");
  expect(result.body.singleResult.errors).toBeUndefined();
  expect(result.body.singleResult.data).toEqual({
    sandboxes: { preview: { module: "acme.example", version: "0.1.0", liveVersion: null } },
  });
});

function approvalGraphql(live: SandboxLive, refusals?: unknown[]) {
  const server = new ApolloServer<GraphqlContext>({
    formatError: (formatted, error) => {
      refusals?.push(unwrapResolverError(error));
      return formatted;
    },
    typeDefs: readFileSync(new URL("../../../../schema.gen.graphql", import.meta.url), "utf8"),
    resolvers: createResolvers({
      release: testLiveImage.release,
      service: live.service,
      appMenuPaths: [],
      approvals: createBuildApprovals({ ...live.dependencies, ...testLiveImage }),
    }),
  });
  onTestFinished(() => server.stop());
  return server;
}
