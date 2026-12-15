import type { AnySchema, ZodRawShapeCompat } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import { z } from "zod";
import * as z3 from "zod/v3";

interface Zod4Def {
  type: string;
  catchall?: { _zod?: { def?: { type?: string } } };
  innerType?: AnySchema;
  in?: AnySchema;
  left?: AnySchema;
  right?: AnySchema;
  options?: AnySchema[];
}

interface Zod4Internals {
  def?: Zod4Def;
}

interface ClosedZod4Input {
  schema: AnySchema;
  keys: readonly string[];
  /** Whether the input schema can be advertised as a root object for `tools/list`. */
  advertisesObject: boolean;
  /** Whether an enclosing intersection can fold this input into one object schema. */
  foldable: boolean;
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

/** Guards a tool's registration schema against unsupported top-level arguments. */
export function guardedInputSchema(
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
  return guardZod4Input(name, inputSchema);
}

function guardZod4Input(name: string, inputSchema: AnySchema): AnySchema | undefined {
  const closed = closedZod4Input(name, inputSchema);
  return closed
    ? guardZod4Closed(name, closed.schema, closed.keys, closed.advertisesObject)
    : openZod4Record(inputSchema);
}

function closedZod4Input(name: string, schema: AnySchema): ClosedZod4Input | null {
  const def = (schema as { _zod?: Zod4Internals })._zod?.def;
  if (def === undefined) return null;
  if (def.type === "object") return closedZod4Object(name, schema, def);
  if (def.type === "readonly") return closedZod4Readonly(name, schema, def);
  if (def.type === "pipe") return closedZod4Pipe(name, schema, def);
  if (def.type === "union") return closedZod4Union(name, schema, def);
  if (def.type === "intersection") return closedZod4Intersection(name, schema, def);
  return null;
}

function closedZod4Object(name: string, schema: AnySchema, def: Zod4Def): ClosedZod4Input | null {
  const catchallType = def.catchall?._zod?.def?.type;
  if (catchallType !== undefined && catchallType !== "never") return null;
  return {
    schema: closeZodObject(name, schema as z.ZodObject),
    keys: Object.keys((schema as z.ZodObject).shape),
    advertisesObject: true,
    foldable: !hasDescription(schema),
  };
}

function closedZod4Readonly(name: string, schema: AnySchema, def: Zod4Def): ClosedZod4Input | null {
  const inner = def.innerType && closedZod4Input(name, def.innerType);
  const cloned = inner && replaceClosedZod4(schema, def, { innerType: inner.schema });
  if (!inner || !cloned) return null;
  return {
    schema: cloned,
    keys: inner.keys,
    advertisesObject: inner.advertisesObject,
    foldable: false,
  };
}

function closedZod4Pipe(name: string, schema: AnySchema, def: Zod4Def): ClosedZod4Input | null {
  const input = def.in && closedZod4Input(name, def.in);
  const cloned = input && replaceClosedZod4(schema, def, { in: input.schema });
  if (!input || !cloned) return null;
  return {
    schema: cloned,
    keys: input.keys,
    advertisesObject: input.advertisesObject,
    foldable: input.foldable && !hasDescription(schema),
  };
}

function closedZod4Union(name: string, schema: AnySchema, def: Zod4Def): ClosedZod4Input | null {
  const options = def.options?.map((option) => closedZod4Input(name, option));
  if (!options?.length || !options.every((option): option is ClosedZod4Input => option !== null)) {
    return null;
  }
  return {
    schema,
    keys: [...new Set(options.flatMap((option) => option.keys))],
    // The SDK cannot represent a root anyOf as its required object-shaped input schema.
    advertisesObject: false,
    foldable: false,
  };
}

function closedZod4Intersection(
  name: string,
  schema: AnySchema,
  def: Zod4Def,
): ClosedZod4Input | null {
  const left = def.left && closedZod4Input(name, def.left);
  const right = def.right && closedZod4Input(name, def.right);
  const cloned =
    left && right && replaceClosedZod4(schema, def, { left: left.schema, right: right.schema });
  if (!left || !right || !cloned) return null;
  const advertisesObject = left.foldable && right.foldable;
  return {
    schema: cloned,
    keys: [...new Set([...left.keys, ...right.keys])],
    advertisesObject,
    foldable: advertisesObject && !hasDescription(schema),
  };
}

function replaceClosedZod4(
  schema: AnySchema,
  def: Zod4Def,
  changes: Record<string, unknown>,
): AnySchema | null {
  const cloneable = schema as unknown as {
    description?: string;
    clone?: (
      def: Record<string, unknown>,
    ) => AnySchema & { describe(description: string): AnySchema };
  };
  if (typeof cloneable.clone !== "function") return null;
  const closed = cloneable.clone({ ...def, ...changes });
  return cloneable.description ? closed.describe(cloneable.description) : closed;
}

function hasDescription(schema: AnySchema): boolean {
  return (schema as unknown as { description?: string }).description !== undefined;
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
  schema: AnySchema,
  keys: readonly string[],
  advertisesObject = true,
): AnySchema {
  const declared = new Set(keys);
  const wrapped = z.preprocess(
    (value, ctx) => {
      const unsupported = unsupportedKeysOf(value, declared);
      if (unsupported.length > 0) {
        ctx.addIssue({
          code: "custom",
          message: unsupportedKeysText(name, unsupported),
          input: value,
        });
      }
      return value;
    },
    schema as Parameters<typeof z.preprocess>[1],
  );
  if (advertisesObject) {
    (wrapped as unknown as { _zod: { def: { shape?: unknown } } })._zod.def.shape = {};
  }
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
