import type { StudioQuery } from "@/__generated__/graphql";

/** Whether the owner's agent can sign in and start a preview: with a connection, or a token that may change sandboxes. */
export function agentCanBuild(
  { myAgentConnection, myAgentTokens }: Pick<StudioQuery, "myAgentConnection" | "myAgentTokens">,
  now: Date,
): boolean {
  return (
    myAgentConnection !== null ||
    myAgentTokens.edges.some(
      ({ node }) =>
        node.access === "READ_AND_WRITE" &&
        node.modules.includes("sandboxes") &&
        Date.parse(node.expiresAt) > now.getTime(),
    )
  );
}
