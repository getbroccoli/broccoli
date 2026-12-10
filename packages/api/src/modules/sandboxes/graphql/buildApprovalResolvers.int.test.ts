import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { ApolloServer } from "@apollo/server";
import { unwrapResolverError } from "@apollo/server/errors";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import { assert, onTestFinished } from "vitest";

import {
  ADMIN,
  availableReleaseCapability,
  claimFreshPackageRun,
  createGraphqlContext,
  expect,
  type SandboxLive,
  sandboxTest as test,
  seedBuildApproval,
  SYSTEM,
  testLiveImage,
} from "#test/support";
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
        autoPublish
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

test("the owner sees an agent's publish attempt attributed to the agent", async ({ live, orm }) => {
  const releaseId = randomUUID();
  await seedBuildApproval(orm, [], {
    releaseId,
    phase: "RELEASE_REQUESTED",
    releaseRequestedBy: live.owner.user!.userId,
    releaseRequestedAt: new Date("2026-01-03T00:00:00Z"),
    requestedByAgent: true,
  });
  const server = approvalGraphql(live);

  const result = await server.executeOperation(
    { query: "{ sandboxes { lastPublishAttempt { id requestedByAgent requestedByViewer } } }" },
    { contextValue: createGraphqlContext(live.owner) },
  );

  assert(result.body.kind === "single");
  expect(result.body.singleResult.errors).toBeUndefined();
  expect(result.body.singleResult.data).toEqual({
    sandboxes: {
      lastPublishAttempt: { id: releaseId, requestedByAgent: true, requestedByViewer: false },
    },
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
      approvals: createBuildApprovals({ ...live.dependencies, ...testLiveImage }),
    }),
  });
  onTestFinished(() => server.stop());
  return server;
}
