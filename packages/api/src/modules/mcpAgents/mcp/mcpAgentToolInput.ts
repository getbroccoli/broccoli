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

interface Zod3TypeDef {
  typeName?: string;
  unknownKeys?: string;
  catchall?: { _def?: Zod3TypeDef };
  schema?: z3.ZodTypeAny;
}

interface Zod4RecordSchema {
  _zod?: { def?: { type?: string } & Record<string, unknown> };
  description?: string;
  clone(def: Record<string, unknown>): Zod4RecordSchema;
  describe(description: string): Zod4RecordSchema;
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
  if (inputSchema === undefined) return guardZod4Closed(name, z.strictObject({}), []);
  if (isRawShape(inputSchema)) {
    const fields = Object.values(inputSchema);
    if (fields.length > 0 && fields.every(isZod3)) {
      const shape = inputSchema as Record<string, unknown>;
      return guardZod3Closed(name, z3.object(inputSchema as z3.ZodRawShape), shape);
    }
    if (fields.some(isZod3)) return undefined;
    return guardZod4Closed(name, z.strictObject(inputSchema), Object.keys(inputSchema));
  }
  if (isZod3(inputSchema)) return guardZod3Input(name, inputSchema);
  if (isClosedZodObject(inputSchema)) {
    return guardZod4Closed(name, closeZodObject(name, inputSchema), Object.keys(inputSchema.shape));
  }
  return openZod4Record(inputSchema);
}

/** A Zod 3 schema, which the MCP library still accepts beside Zod 4's. */
function isZod3(schema: unknown): schema is z3.ZodTypeAny {
  return typeof schema === "object" && schema !== null && "_def" in schema && !("_zod" in schema);
}

function zod3Def(schema: z3.ZodTypeAny): Zod3TypeDef {
  return schema._def as Zod3TypeDef;
}

function guardZod3Input(name: string, schema: z3.ZodTypeAny): AnySchema | undefined {
  const inspected = inspectZod3Input(schema);
  if (inspected === null) return undefined;
  if (inspected.kind === "record") return advertiseZod3Record(schema);
  return guardZod3Closed(name, schema, inspected.shape);
}

function inspectZod3Input(
  schema: z3.ZodTypeAny,
): { kind: "record" } | { kind: "closed"; shape: Record<string, unknown> } | null {
  const def = zod3Def(schema);
  if (def.typeName === "ZodEffects" && def.schema) return inspectZod3Input(def.schema);
  if (def.typeName === "ZodRecord") return { kind: "record" };
  if (def.typeName !== "ZodObject") return null;
  // By name, since a module may bring its own copy of Zod 3.
  if (def.unknownKeys === "passthrough" || def.catchall?._def?.typeName !== "ZodNever") return null;
  return { kind: "closed", shape: (schema as unknown as { shape: Record<string, unknown> }).shape };
}

/** Keeps an open Zod 3 dictionary visible in `tools/list` by marking it as object-shaped. */
function advertiseZod3Record(schema: z3.ZodTypeAny): AnySchema {
  const prototype = Object.getPrototypeOf(schema) as object | null;
  const copy = Object.create(prototype) as z3.ZodTypeAny;
  Object.defineProperties(copy, Object.getOwnPropertyDescriptors(schema));
  Object.defineProperty(copy, "shape", { value: {}, configurable: true });
  return copy as AnySchema;
}

function guardZod3Closed(
  name: string,
  schema: z3.ZodTypeAny,
  shape: Record<string, unknown>,
): AnySchema {
  const declared = new Set(Object.keys(shape));
  const wrapped = z3.preprocess((value, ctx) => {
    const unsupported = unsupportedKeysOf(value, declared);
    if (unsupported.length > 0) {
      ctx.addIssue({
        code: z3.ZodIssueCode.custom,
        message: unsupportedKeysText(name, unsupported),
        fatal: true,
      });
    }
    return value;
  }, schema);
  Object.defineProperty(wrapped, "shape", { value: shape, configurable: true });
  return wrapped as AnySchema;
}

function guardZod4Closed(
  name: string,
  schema: Parameters<typeof z.preprocess>[1],
  keys: readonly string[],
): AnySchema {
  const declared = new Set(keys);
  const wrapped = z.preprocess((value, ctx) => {
    const unsupported = unsupportedKeysOf(value, declared);
    if (unsupported.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: unsupportedKeysText(name, unsupported),
        input: value,
      });
    }
    return value;
  }, schema);
  (wrapped as unknown as { _zod: { def: { shape?: unknown } } })._zod.def.shape = {};
  return wrapped as AnySchema;
}

function unsupportedKeysOf(value: unknown, declared: ReadonlySet<string>): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  return Object.keys(value).filter((key) => !declared.has(key));
}

function openZod4Record(inputSchema: AnySchema): AnySchema | undefined {
  const schema = inputSchema as unknown as Zod4RecordSchema;
  const def = schema._zod?.def;
  if (def?.type !== "record" || typeof schema.clone !== "function") return undefined;
  const cloned = schema.clone({ ...def, shape: {} });
  return (schema.description
    ? cloned.describe(schema.description)
    : cloned) as unknown as AnySchema;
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
function closeZodObject(name: string, schema: z.ZodObject): z.ZodObject {
  const closed = schema.clone({
    ...schema.def,
    catchall: z.never(),
    error: unsupportedKeyError(name),
  });
  return schema.description ? closed.describe(schema.description) : closed;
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
