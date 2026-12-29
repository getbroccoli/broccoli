import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type {
  AnySchema,
  SchemaOutput,
  ShapeOutput,
  ZodRawShapeCompat,
} from "@modelcontextprotocol/sdk/server/zod-compat.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

import type { SecurityContext } from "../security";

/** What a person allows their agent: to read, and later to change, what they themselves may. */
export const AGENT_SCOPES = ["broccoli:read", "broccoli:write"] as const;

export type AgentScope = (typeof AGENT_SCOPES)[number];

/** What an agent hears when its person has no employee record. */
export const NO_EMPLOYEE = "You have no employee record in Broccoli.";

/** Describes one tool, typing its answer's `input` from `inputSchema`. */
export function agentTool<
  Answer extends object,
  Input extends AgentToolInput | undefined = undefined,
>(tool: AgentTool<Input, Answer>): AnyAgentTool {
  return tool as unknown as AnyAgentTool;
}

/** A module's tools for people's agents, from one list of them. */
export function agentToolPart({
  instruction,
  tools,
}: {
  /** A line the agent reads when it connects, such as the order to call the tools in. */
  instruction?: string;
  tools: readonly AnyAgentTool[];
}): AgentToolPart {
  return {
    ...(instruction && { instruction }),
    scopes: Object.fromEntries(tools.map(({ name, scope }) => [name, { scope }])),
    register(server, ctx, run, call) {
      for (const { name, answer, countOf, ...definition } of tools) {
        server.registerTool(name, definition, (input: unknown) =>
          run({
            tool: name,
            // Without an input schema, the first argument is the request's details, not an input.
            answer: () => answer(ctx, definition.inputSchema && input, call),
            ...(countOf && { countOf }),
          }),
        );
      }
    },
  };
}

export type AgentToolInput = ZodRawShapeCompat | AnySchema;

/** One tool: its name, the scope its token must hold, what the agent reads about it, and its answer. */
export interface AgentTool<Input extends AgentToolInput | undefined, Answer extends object> {
  name: string;
  scope: AgentScope;
  title: string;
  description: string;
  /** Leave it out for a tool that takes no arguments. */
  inputSchema?: Input;
  outputSchema?: AgentToolInput;
  annotations?: ToolAnnotations;
  /** Answers as `ctx`; `call.origin` is where the call reached Broccoli, to build an absolute link. */
  answer: (
    ctx: SecurityContext,
    input: AgentToolArguments<Input>,
    call: { origin: string },
  ) => Promise<Answer>;
  /** How many records it returned, for the person's agent activity. */
  countOf?: (answer: Answer) => number;
}

/** A tool whose input type `agentTool` has already checked. */
export type AnyAgentTool = AgentTool<AgentToolInput | undefined, object>;

/** What a tool's answer gets for its input schema. */
export type AgentToolArguments<Input> = Input extends ZodRawShapeCompat
  ? ShapeOutput<Input>
  : Input extends AnySchema
    ? SchemaOutput<Input>
    : undefined;

/** What `agentToolPart` builds: a module's tools for people's agents, and how to use them together. */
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
