import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import type { SecurityContext } from "../security";

/** What a person allows their agent: to read, and later to change, what they themselves may. */
export const AGENT_SCOPES = ["broccoli:read", "broccoli:write"] as const;

export type AgentScope = (typeof AGENT_SCOPES)[number];

/** What an agent hears when its person has no employee record. */
export const NO_EMPLOYEE = "You have no employee record in Broccoli.";

/** A module's tools for people's agents, and how to use them together. */
export interface AgentToolPart {
  /** A line the agent reads when it connects, such as the order to call the tools in. */
  instruction?: string;
  /** Each tool, with the scope its token must hold. */
  scopes: Record<string, { scope: AgentScope }>;
  /** Adds the tools to `server`, each acting as `ctx` and answering through `run`; only tools in `scopes`. */
  register: (
    server: Pick<McpServer, "registerTool">,
    ctx: SecurityContext,
    run: AgentToolRun,
    /** Where the call reached Broccoli, so a tool can build an absolute link for the agent's shell. */
    call: { origin: string },
  ) => void;
}

/** One tool call: its answer, and how many records it returned for tools that count. */
export interface AgentToolCall<T> {
  tool: string;
  answer: () => Promise<T>;
  countOf?: (value: T) => number;
  /** What the model reads, and what only the chat app's card gets in `_meta`. */
  split?: (value: T) => { shown: object; meta: Record<string, unknown> };
}

/** Runs one tool call as the caller, records it as the person's agent activity, and answers the agent. */
export type AgentToolRun = <T extends object>(call: AgentToolCall<T>) => Promise<CallToolResult>;
