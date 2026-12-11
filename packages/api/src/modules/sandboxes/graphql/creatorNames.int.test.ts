import { readFileSync } from "node:fs";
import { ApolloServer } from "@apollo/server";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import { assert, onTestFinished } from "vitest";

import { createGraphqlContext, expect, sandboxTest as test, type SandboxLive } from "#test/support";
import { createBuildApprovals } from "../../../core/sandboxes";
import { createEmployeeReadService } from "../../employees";
import { createResolvers } from "./resolvers";

test("names a preview's creator by their linked employee", async ({ live, seed }) => {
  await seed.employee({
    userId: live.owner.user!.userId,
    firstName: "Oliver",
    lastName: "Bennett",
  });
  await live.start();

  const preview = await previewAgentName(live);

  expect(preview.data).toEqual({ sandboxes: { preview: { agentOfName: "Oliver Bennett" } } });
});

test("names a preview's creator by their account when no employee is linked", async ({ live }) => {
  await live.start();

  const preview = await previewAgentName(live);

  expect(preview.data).toEqual({ sandboxes: { preview: { agentOfName: "User" } } });
});

async function previewAgentName(live: SandboxLive) {
  const employees = createEmployeeReadService({ orm: live.dependencies.orm });
  const server = new ApolloServer<GraphqlContext>({
    typeDefs: readFileSync(new URL("../../../../schema.gen.graphql", import.meta.url), "utf8"),
    resolvers: createResolvers({
      release: live.dependencies.release,
      service: live.service,
      appMenuPaths: [],
      approvals: createBuildApprovals(live.dependencies),
      creatorNames: employees.readEmployeeNamesByUserIds,
    }),
  });
  onTestFinished(() => server.stop());
  const result = await server.executeOperation(
    { query: "{ sandboxes { preview { agentOfName } } }" },
    { contextValue: createGraphqlContext(live.owner) },
  );
  assert(result.body.kind === "single");
  return result.body.singleResult;
}
