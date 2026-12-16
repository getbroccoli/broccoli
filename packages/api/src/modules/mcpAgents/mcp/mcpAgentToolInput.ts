import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AnySchema, ZodRawShapeCompat } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import { guardedInputSchema } from "./guardedInputSchema";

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

export type ToolHandler = (
  input: unknown,
  extra: unknown,
) => CallToolResult | Promise<CallToolResult>;

type RawRegistration = (name: string, config: ToolRegistration, callback: ToolHandler) => unknown;

interface RegisteredToolHandle {
  inputSchema?: AnySchema;
  update(updates: {
    paramsSchema?: ZodRawShapeCompat;
    annotations?: unknown;
    callback?: ToolHandler;
  }): void;
}

/**
 * Wraps a server's `registerTool` so a closed input rejects unsupported top-level arguments before
 * the handler runs, reusing the registration schema for validation and `tools/list`. A schema
 * given later through the handle's `update` is guarded the same way.
 */
export function guardedToolRegistrar(
  server: AgentToolRegistrar,
  {
    wrapCallback,
  }: {
    wrapCallback?: (name: string, annotations: unknown, callback: ToolHandler) => ToolHandler;
  } = {},
): AgentToolRegistrar {
  const register = server.registerTool.bind(server) as unknown as RawRegistration;
  return {
    registerTool: ((name: string, config: ToolRegistration, callback: ToolHandler) => {
      const scoped = wrapCallback ? wrapCallback(name, config.annotations, callback) : callback;
      const guarded = guardRegistration(name, config, scoped);
      const handle = register(name, guarded.config, guarded.callback) as RegisteredToolHandle;
      guardUpdates(
        name,
        handle,
        callback,
        config.inputSchema === undefined,
        config.annotations,
        wrapCallback,
      );
      return handle;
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
    return { config: { ...config, inputSchema }, callback: withoutInput(callback) };
  }
  return { config: { ...config, inputSchema }, callback };
}

/** A tool with no input is registered with an empty one, so the library passes it `(input, extra)`. */
function withoutInput(callback: ToolHandler): ToolHandler {
  return (_input, extra) => callback(extra, undefined);
}

function guardUpdates(
  name: string,
  handle: RegisteredToolHandle,
  callback: ToolHandler,
  registeredWithoutInput: boolean,
  annotations: unknown,
  wrapCallback?: (name: string, annotations: unknown, callback: ToolHandler) => ToolHandler,
): void {
  let currentCallback = callback;
  let currentAnnotations = annotations;
  let withoutInputNow = registeredWithoutInput;
  const update = handle.update.bind(handle);
  handle.update = (updates) => {
    const replaced = { ...updates };
    const wasWithoutInput = withoutInputNow;
    const guarded = updates.paramsSchema
      ? guardedInputSchema(name, updates.paramsSchema)
      : undefined;
    if (updates.paramsSchema) withoutInputNow = false;
    if (updates.callback) currentCallback = updates.callback;
    if (updates.annotations !== undefined) currentAnnotations = updates.annotations;
    if (
      updates.callback ||
      updates.annotations !== undefined ||
      wasWithoutInput !== withoutInputNow
    ) {
      const scoped = wrapCallback
        ? wrapCallback(name, currentAnnotations, currentCallback)
        : currentCallback;
      replaced.callback = withoutInputNow ? withoutInput(scoped) : scoped;
    }
    update(replaced);
    // The library's update expects a raw shape, so replace the registered schema with its guarded form.
    if (guarded) handle.inputSchema = guarded;
  };
}
