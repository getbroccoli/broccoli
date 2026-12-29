import {
  type GraphQLArgument,
  type GraphQLInputField,
  type GraphQLInputType,
  type GraphQLNamedInputType,
  getNamedType,
  isEnumType,
  isInputObjectType,
  isListType,
  isNonNullType,
  isRequiredInputField,
} from "graphql";
import { z } from "zod";

import type { AgentOperation } from "./catalogue";

/** The most rows an operation's page may hold. */
export const MAX_PAGE_SIZE = 200;

export type JsonSchema = Record<string, unknown>;

/** The JSON Schema of an operation's values, for the agent that fills them in. */
export function valuesSchemaOf(operation: AgentOperation): JsonSchema {
  if (operation.source === "page_action") return zodSchema(operation.params);
  if (operation.source !== "graphql") return zodSchema(operation.values);
  const { args } = operation.field;
  const definitions = new Map<string, JsonSchema>();
  const input = soleInputOf(args);
  const schema = input
    ? objectSchema(Object.values(input.getFields()), definitions)
    : objectSchema(args, definitions);
  return definitions.size === 0 ? schema : { ...schema, $defs: Object.fromEntries(definitions) };
}

/** The input object of an operation whose only argument is `input`, whose values are that input's. */
export function soleInputOf(args: readonly GraphQLArgument[]) {
  if (args.length !== 1 || args[0]!.name !== "input") return null;
  const type = getNamedType(args[0]!.type);
  return isInputObjectType(type) ? type : null;
}

/** A module's own schema may use what JSON Schema can't say, or another zod; the operation still checks its values. */
function zodSchema(params: z.ZodType): JsonSchema {
  try {
    return { ...z.toJSONSchema(params, { io: "input" }), $schema: undefined };
  } catch {
    return { type: "object", description: "Broccoli checks these values when the operation runs." };
  }
}

function objectSchema(
  fields: readonly (GraphQLArgument | GraphQLInputField)[],
  definitions: Map<string, JsonSchema>,
): JsonSchema {
  const required = fields.filter(isRequiredInputField).map(({ name }) => name);
  return {
    type: "object",
    properties: Object.fromEntries(
      fields.map((field) => [field.name, fieldSchema(field, definitions)]),
    ),
    ...(required.length > 0 && { required }),
    additionalProperties: false,
  };
}

function fieldSchema(
  { name, type, description, defaultValue }: GraphQLArgument | GraphQLInputField,
  definitions: Map<string, JsonSchema>,
): JsonSchema {
  return {
    ...typeSchema(type, definitions),
    ...(description && { description }),
    ...(defaultValue !== undefined && { default: defaultValue }),
    ...(name === "first" && { maximum: MAX_PAGE_SIZE }),
  };
}

function typeSchema(type: GraphQLInputType, definitions: Map<string, JsonSchema>): JsonSchema {
  if (isNonNullType(type)) return requiredTypeSchema(type.ofType, definitions);
  const schema = requiredTypeSchema(type, definitions);
  if (Array.isArray(schema.enum)) return { ...schema, enum: [...(schema.enum as unknown[]), null] };
  if (schema.type) return { ...schema, type: [schema.type, "null"] };
  return schema.$ref ? { anyOf: [schema, { type: "null" }] } : schema;
}

function requiredTypeSchema(
  type: GraphQLInputType,
  definitions: Map<string, JsonSchema>,
): JsonSchema {
  if (isListType(type)) {
    return { type: "array", items: typeSchema(type.ofType, definitions) };
  }
  return namedTypeSchema(type, definitions);
}

function namedTypeSchema(
  type: GraphQLNamedInputType,
  definitions: Map<string, JsonSchema>,
): JsonSchema {
  if (isEnumType(type)) return { enum: type.getValues().map(({ name }) => name) };
  if (!isInputObjectType(type)) return SCALARS[type.name] ?? {};
  if (!definitions.has(type.name)) {
    // Named before its fields are read, so a type that holds itself ends here.
    definitions.set(type.name, {});
    definitions.set(type.name, objectSchema(Object.values(type.getFields()), definitions));
  }
  return { $ref: `#/$defs/${type.name}` };
}

const SCALARS: Record<string, JsonSchema> = {
  ID: { type: "string" },
  String: { type: "string" },
  Int: { type: "integer" },
  Float: { type: "number" },
  Boolean: { type: "boolean" },
  Date: { type: "string", format: "date" },
  DateTime: { type: "string", format: "date-time" },
};
