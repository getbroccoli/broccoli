import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AnySchema, ZodRawShapeCompat } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

/** The part of `McpServer` that registers a tool. */
export type AgentToolRegistrar = Pick<McpServer, "registerTool">;

/** A tool's registration, before its input schema is guarded. */
interface ToolRegistration {
  title?: string;
  description?: string;
  inputSchema?: ZodRawShapeCompat | AnySchema;
  outputSchema?: ZodRawShapeCompat | AnySchema;
  annotations?: unknown;
  _meta?: Record<string, unknown>;
}

type ToolHandler = (input: unknown, extra: unknown) => CallToolResult | Promise<CallToolResult>;

type RawRegistration = (name: string, config: ToolRegistration, callback: ToolHandler) => unknown;

interface ZodObjectInternals {
  def: {
    type: string;
    catchall?: { _zod?: { def?: { type?: string } } };
  };
}

/**
 * Wraps a server's `registerTool` so a closed input rejects unsupported top-level arguments before
 * the handler runs, reusing the registration schema for validation and `tools/list`.
 */
export function guardedToolRegistrar(server: AgentToolRegistrar): AgentToolRegistrar {
  const register = server.registerTool.bind(server) as unknown as RawRegistration;
  return {
    registerTool: ((name: string, config: ToolRegistration, callback: ToolHandler) => {
      const guarded = guardRegistration(name, config, callback);
      return register(name, guarded.config, guarded.callback);
    }) as unknown as AgentToolRegistrar["registerTool"],
  };
}

function guardRegistration(
  name: string,
  config: ToolRegistration,
  callback: ToolHandler,
): { config: ToolRegistration; callback: ToolHandler } {
  const inputSchema = guardedInputSchema(name, config.inputSchema);
  if (inputSchema === undefined) return { config, callback };
  if (config.inputSchema === undefined) {
    return {
      config: { ...config, inputSchema },
      callback: (_input, extra) => callback(extra, undefined),
    };
  }
  return { config: { ...config, inputSchema }, callback };
}

function guardedInputSchema(
  name: string,
  inputSchema: ZodRawShapeCompat | AnySchema | undefined,
): AnySchema | undefined {
  if (inputSchema === undefined) return z.strictObject({}, { error: unsupportedKeyError(name) });
  if (isRawShape(inputSchema)) {
    return z.strictObject(inputSchema, { error: unsupportedKeyError(name) });
  }
  if (isClosedZodObject(inputSchema)) return closeZodObject(name, inputSchema);
  return undefined;
}

function isRawShape(inputSchema: ZodRawShapeCompat | AnySchema): inputSchema is ZodRawShapeCompat {
  return !("_zod" in inputSchema) && !("_def" in inputSchema);
}

function isClosedZodObject(schema: AnySchema): schema is z.ZodObject {
  const internals = (schema as { _zod?: ZodObjectInternals })._zod;
  if (internals?.def.type !== "object") return false;
  const catchallType = internals.def.catchall?._zod?.def?.type;
  return catchallType === undefined || catchallType === "never";
}

/** Clones an object schema as closed, keeping its fields, checks and descriptions. */
function closeZodObject(name: string, schema: z.ZodObject): AnySchema {
  return schema.clone({
    ...schema.def,
    catchall: z.never(),
    error: unsupportedKeyError(name),
  });
}

function unsupportedKeyError(toolName: string): (issue: z.core.$ZodRawIssue) => string | undefined {
  return (issue) => {
    if (issue.code !== "unrecognized_keys" || (issue.path?.length ?? 0) > 0) return undefined;
    const names = issue.keys.map((key) => JSON.stringify(key)).join(", ");
    const kind = issue.keys.length === 1 ? "argument" : "arguments";
    return `Unsupported ${kind} for ${toolName}: ${names}. Call tools/list to see the input schema.`;
  };
}
