import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AnySchema, ZodRawShapeCompat } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import * as z3 from "zod/v3";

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

interface RegisteredToolHandle {
  inputSchema?: AnySchema;
  update(updates: { paramsSchema?: ZodRawShapeCompat; callback?: ToolHandler }): void;
}

interface Zod4RecordInternals {
  def: {
    type: string;
    keyType?: { _zod?: { def?: { type?: string; checks?: unknown[] } } };
    valueType?: z.ZodType;
  };
}

interface Zod3TypeDef {
  typeName?: string;
  unknownKeys?: string;
  catchall?: { _def?: Zod3TypeDef };
  keyType?: { _def?: Zod3TypeDef & { checks?: unknown[] } };
  valueType?: z3.ZodTypeAny;
}

/**
 * Wraps a server's `registerTool` so a closed input rejects unsupported top-level arguments before
 * the handler runs, reusing the registration schema for validation and `tools/list`. A schema
 * given later through the handle's `update` is guarded the same way.
 */
export function guardedToolRegistrar(server: AgentToolRegistrar): AgentToolRegistrar {
  const register = server.registerTool.bind(server) as unknown as RawRegistration;
  return {
    registerTool: ((name: string, config: ToolRegistration, callback: ToolHandler) => {
      const guarded = guardRegistration(name, config, callback);
      const handle = register(name, guarded.config, guarded.callback) as RegisteredToolHandle;
      guardUpdates(name, handle, callback, config.inputSchema === undefined);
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
): void {
  let current = callback;
  let withoutInputNow = registeredWithoutInput;
  const update = handle.update.bind(handle);
  handle.update = (updates) => {
    const replaced = { ...updates };
    const wasWithoutInput = withoutInputNow;
    const guarded = updates.paramsSchema
      ? guardedInputSchema(name, updates.paramsSchema)
      : undefined;
    if (updates.paramsSchema) withoutInputNow = false;
    if (updates.callback) current = updates.callback;
    if (updates.callback || wasWithoutInput !== withoutInputNow) {
      replaced.callback = withoutInputNow ? withoutInput(current) : current;
    }
    update(replaced);
    // The library's update expects a raw shape, so replace the registered schema with its guarded form.
    if (guarded) handle.inputSchema = guarded;
  };
}

function guardedInputSchema(
  name: string,
  inputSchema: ZodRawShapeCompat | AnySchema | undefined,
): AnySchema | undefined {
  if (inputSchema === undefined) return z.strictObject({}, { error: unsupportedKeyError(name) });
  if (isRawShape(inputSchema)) {
    const fields = Object.values(inputSchema);
    if (fields.length > 0 && fields.every(isZod3)) {
      return closeZod3Object(name, z3.object(inputSchema as z3.ZodRawShape));
    }
    if (fields.some(isZod3)) return undefined;
    return z.strictObject(inputSchema, { error: unsupportedKeyError(name) });
  }
  if (isZod3(inputSchema)) {
    if (isClosedZod3Object(inputSchema)) return closeZod3Object(name, inputSchema);
    return openZod3Record(inputSchema);
  }
  if (isClosedZodObject(inputSchema)) return closeZodObject(name, inputSchema);
  return openZod4Record(inputSchema);
}

/** A Zod 3 schema, which the MCP library still accepts beside Zod 4's. */
function isZod3(schema: unknown): schema is z3.ZodTypeAny {
  return typeof schema === "object" && schema !== null && "_def" in schema && !("_zod" in schema);
}

function isClosedZod3Object(schema: z3.ZodTypeAny): schema is z3.AnyZodObject {
  // By name, since a module may bring its own copy of Zod 3.
  const def = zod3Def(schema);
  return (
    def.typeName === "ZodObject" &&
    def.unknownKeys !== "passthrough" &&
    def.catchall?._def?.typeName === "ZodNever"
  );
}

function zod3Def(schema: z3.ZodTypeAny): Zod3TypeDef {
  return schema._def as Zod3TypeDef;
}

/** The Zod 3 counterpart of `closeZodObject`. */
function closeZod3Object(name: string, schema: z3.AnyZodObject): AnySchema {
  const previous = schema._def.errorMap;
  const errorMap: z3.ZodErrorMap = (issue, context) => {
    if (issue.code === "unrecognized_keys" && issue.path.length === 0) {
      return { message: unsupportedKeysText(name, issue.keys) };
    }
    return previous ? previous(issue, context) : { message: context.defaultError };
  };
  return new z3.ZodObject({ ...schema._def, unknownKeys: "strict", errorMap });
}

/** Keeps an open string-keyed record visible in `tools/list` by expressing it as a catchall object. */
function openZod3Record(schema: z3.ZodTypeAny): AnySchema | undefined {
  const def = zod3Def(schema);
  const keyDef = def.keyType?._def;
  if (def.typeName !== "ZodRecord" || keyDef?.typeName !== "ZodString") return undefined;
  if ((keyDef.checks?.length ?? 0) > 0) return undefined;
  return def.valueType ? (z3.object({}).catchall(def.valueType) as AnySchema) : undefined;
}

function openZod4Record(inputSchema: AnySchema): AnySchema | undefined {
  const def = (inputSchema as { _zod?: Zod4RecordInternals })._zod?.def;
  if (def?.type !== "record" || def.keyType?._zod?.def?.type !== "string") return undefined;
  if ((def.keyType._zod.def.checks?.length ?? 0) > 0) return undefined;
  return def.valueType ? z.object({}).catchall(def.valueType) : undefined;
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
    return unsupportedKeysText(toolName, issue.keys);
  };
}

function unsupportedKeysText(toolName: string, keys: readonly string[]): string {
  const names = keys.map((key) => JSON.stringify(key)).join(", ");
  const kind = keys.length === 1 ? "argument" : "arguments";
  return `Unsupported ${kind} for ${toolName}: ${names}. Call tools/list to see the input schema.`;
}
