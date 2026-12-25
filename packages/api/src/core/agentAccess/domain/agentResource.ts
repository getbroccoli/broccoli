/** Where agents call Broccoli's MCP server. */
export const MCP_PATH = "/api/mcp";

/** Where an agent's one-time link sends or gets its file, under the instance's origin. */
export const AGENT_FILES_PATH = "/api/agent-files";

/** Every path a connected agent calls. */
export const AGENT_PATHS = [MCP_PATH, AGENT_FILES_PATH];

/** The web app's page where a person allows their agent. */
export const ALLOW_AGENT_PAGE = "/agent/allow";

/** The OAuth resource an agent's token must name: the MCP server at the instance's address. */
export function agentResourceOf(origin: string): string {
  return `${origin}${MCP_PATH}`;
}

/** Where an agent reads how to get a token for the MCP server at `origin`. */
export function agentResourceMetadataOf(origin: string): string {
  return `${origin}/.well-known/oauth-protected-resource${MCP_PATH}`;
}
