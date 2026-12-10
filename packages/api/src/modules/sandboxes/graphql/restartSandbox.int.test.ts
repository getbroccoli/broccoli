import { readFileSync } from "node:fs";
import { ApolloServer } from "@apollo/server";
import { assert, onTestFinished } from "vitest";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import { unwrapResolverError } from "@apollo/server/errors";
import { createGraphqlContext, expect, sandboxTest as test, taskService } from "#test/support";
import { createBuildApprovals } from "../../../core/sandboxes";
import { createResolvers } from "./resolvers";

test("the owner's agent cannot restart a stopped preview through Settings", async ({
  live,
  orm,
}) => {
  const { sandboxId, runId } = await live.start();
  await live.end(runId);
  let refusal: unknown;
  const server = new ApolloServer<GraphqlContext>({
    formatError: (formatted, error) => {
      refusal = unwrapResolverError(error);
      return formatted;
    },
    typeDefs: readFileSync(new URL("../../../../schema.gen.graphql", import.meta.url), "utf8"),
    resolvers: createResolvers(
      {
        release: live.dependencies.release,
        service: live.service,
        approvals: createBuildApprovals(live.dependencies),
      },
      taskService(orm),
    ),
  });

  onTestFinished(() => server.stop());
  const result = await server.executeOperation(
    {
      query:
        "mutation($id: ID!) { sandboxes { restartSandbox(input: {id: $id}) { sandbox { id } } } }",
      variables: { id: sandboxId },
    },
    { contextValue: createGraphqlContext(live.agent) },
  );
  assert(result.body.kind === "single");
  expect(refusal).toMatchObject({ code: "FORBIDDEN" });
});
