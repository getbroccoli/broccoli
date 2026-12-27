import {
  type DocumentNode,
  type GraphQLSchema,
  GraphQLError,
  getNamedType,
  getVariableValues,
  isLeafType,
  Kind,
  OperationTypeNode,
  parse,
  parseType,
  print,
  type SelectionNode,
  specifiedRules,
  TypeInfo,
  validate,
  type VariableDefinitionNode,
  visit,
  visitWithTypeInfo,
} from "graphql";
import { ApplicationError } from "@getbroccoli/sdk";

import { depthLimit, MAX_DEPTH, MAX_TOKENS } from "../../../../core/graphql";
import type { GraphqlOperation } from "./catalogue";
import { fieldNode, plainFieldsOf, receiptFieldsOf, selectionSetOf } from "./plainFields";
import { returnedTypesOf, SHORT_RETURNS_LENGTH } from "./returnedTypes";
import { MAX_PAGE_SIZE, soleInputOf } from "./valuesSchema";

/** One GraphQL document that runs exactly one operation, checked before it runs. */
export interface OperationDocument {
  document: DocumentNode;
  variables: Record<string, unknown>;
}

/**
 * The document that runs `operation` with an agent's `values`, answering `fields` or, without
 * them, its plain fields. Refuses a mistake with what is wrong, before anything runs.
 */
export function operationDocument(
  schema: GraphQLSchema,
  operation: GraphqlOperation,
  values: Record<string, unknown>,
  fields?: string,
): OperationDocument {
  const variables = soleInputOf(operation.field.args) ? { input: values } : values;
  const variableDefinitions = variablesOf(operation, variables);
  if (typeof values.first === "number") requirePageSize(values.first);
  const build = (selections: readonly SelectionNode[]) =>
    withIds(schema, documentOf(operation, variableDefinitions, selections));
  const document = build(
    fields === undefined ? defaultSelections(operation, build) : agentSelections(operation, fields),
  );
  requireValid(schema, document, variableDefinitions, variables, () =>
    fields === undefined ? [] : [returnedTypesOf(operation, SHORT_RETURNS_LENGTH)],
  );
  return { document, variables };
}

export function refused(message: string): ApplicationError {
  return new ApplicationError("INVALID_INPUT", message);
}

/** How deep an answer goes when the agent names no fields. */
const DEFAULT_LEVELS = 2;

/** The plain fields two levels deep, or one when two take more than a request may hold. */
function defaultSelections(
  { field }: GraphqlOperation,
  build: (selections: readonly SelectionNode[]) => DocumentNode,
): SelectionNode[] {
  const type = getNamedType(field.type);
  const selections = plainFieldsOf(type, DEFAULT_LEVELS);
  return isWithinTokens(build(selections)) ? selections : plainFieldsOf(type, 1);
}

/** The agent's own selection, parsed apart from the operation so it can add no second one. */
function agentSelections({ name, field }: GraphqlOperation, fields: string) {
  if (isLeafType(getNamedType(field.type))) {
    throw refused(`${name} answers one plain value; leave out fields.`);
  }
  const parsed = parseSelections(fields);
  visit(parsed, {
    FragmentSpread: () => {
      throw refused("fields can't use a named fragment; write its fields out.");
    },
    Directive: () => {
      throw refused("fields can't use directives.");
    },
    Variable: () => {
      throw refused("fields can't use variables; write the value itself.");
    },
    Argument: ({ name: { value: argument }, value }) => {
      if (argument === "first" && value.kind === Kind.INT) requirePageSize(Number(value.value));
    },
  });
  return parsed.selections;
}

function parseSelections(fields: string) {
  const text = fields.trim().startsWith("{") ? fields : `{${fields}\n}`;
  let document: DocumentNode;
  try {
    document = parse(text, { maxTokens: MAX_TOKENS, noLocation: true });
  } catch (error) {
    throw refused(`fields could not be read. ${(error as Error).message}`);
  }
  const [definition, second] = document.definitions;
  if (second || definition?.kind !== Kind.OPERATION_DEFINITION) {
    throw refused("fields takes one selection of fields, such as: id name.");
  }
  return definition.selectionSet;
}

/** One variable for each given argument, with the type the schema gives it. */
function variablesOf(
  { name, field }: GraphqlOperation,
  variables: Record<string, unknown>,
): VariableDefinitionNode[] {
  const args = new Map(field.args.map((arg) => [arg.name, arg]));
  const unknown = Object.keys(variables).filter((key) => !args.has(key));
  if (unknown.length > 0) throw refused(`${name} takes no ${unknown.join(", ")}.`);
  return Object.keys(variables).map((key) => ({
    kind: Kind.VARIABLE_DEFINITION,
    variable: variableNode(key),
    type: parseType(String(args.get(key)!.type), { noLocation: true }),
  }));
}

function documentOf(
  { path, kind, field }: GraphqlOperation,
  variableDefinitions: VariableDefinitionNode[],
  selections: readonly SelectionNode[],
): DocumentNode {
  const receipt = kind === "write" ? receiptFieldsOf(getNamedType(field.type)) : [];
  // Agents often read `error` as an object where it is a union; the receipt reads all of it.
  const asked = receipt.some(isErrorField)
    ? selections.filter((selection) => !isErrorField(selection))
    : selections;
  const all = [...asked, ...receipt];
  const called = {
    ...fieldNode(field.name, all.length > 0 ? all : undefined),
    arguments: variableDefinitions.map(({ variable }) => ({
      kind: Kind.ARGUMENT as const,
      name: variable.name,
      value: variable,
    })),
  };
  return {
    kind: Kind.DOCUMENT,
    definitions: [
      {
        kind: Kind.OPERATION_DEFINITION,
        operation: kind === "write" ? OperationTypeNode.MUTATION : OperationTypeNode.QUERY,
        variableDefinitions,
        selectionSet: selectionSetOf([path.length === 1 ? called : fieldNode(path[0]!, [called])]),
      },
    ],
  };
}

function isErrorField(selection: SelectionNode): boolean {
  return selection.kind === Kind.FIELD && selection.name.value === "error";
}

/** Adds each selected record's id, so an agent can always name the record it read. */
function withIds(schema: GraphQLSchema, document: DocumentNode): DocumentNode {
  const typeInfo = new TypeInfo(schema);
  return visit(
    document,
    visitWithTypeInfo(typeInfo, {
      SelectionSet: {
        leave: (node) => {
          const type = typeInfo.getParentType();
          const id = type && "getFields" in type ? type.getFields().id : undefined;
          if (!id || id.args.length > 0) return undefined;
          const selectsId = node.selections.some(
            (selection) =>
              selection.kind === Kind.FIELD && !selection.alias && selection.name.value === "id",
          );
          return selectsId ? undefined : selectionSetOf([fieldNode("id"), ...node.selections]);
        },
      },
    }),
  );
}

/** Checks the document as `POST /api/graphql` would: GraphQL quotes typed values, so a mistake must not reach its logs. */
function requireValid(
  schema: GraphQLSchema,
  document: DocumentNode,
  variableDefinitions: VariableDefinitionNode[],
  variables: Record<string, unknown>,
  fieldsHint: () => string[],
) {
  if (!isWithinTokens(document)) throw refused("Ask for fewer fields.");
  const problems = validate(schema, document, [...specifiedRules, depthLimit(MAX_DEPTH)]);
  const { errors } = problems.length
    ? { errors: problems }
    : getVariableValues(schema, variableDefinitions, variables, { maxErrors: MAX_PROBLEMS });
  if (errors && errors.length > 0) {
    const messages = errors.slice(0, MAX_PROBLEMS).map(({ message }) => message);
    throw refused([...messages, ...(problems.length > 0 ? fieldsHint() : [])].join(" "));
  }
}

/** Enough to correct a call by, without repeating one mistake for every row. */
const MAX_PROBLEMS = 5;

function isWithinTokens(document: DocumentNode): boolean {
  try {
    parse(print(document), { maxTokens: MAX_TOKENS });
    return true;
  } catch (error) {
    if (error instanceof GraphQLError) return false;
    throw error;
  }
}

function requirePageSize(first: number) {
  if (first > MAX_PAGE_SIZE) throw refused(`first is at most ${MAX_PAGE_SIZE}.`);
}

function variableNode(name: string) {
  return {
    kind: Kind.VARIABLE as const,
    name: { kind: Kind.NAME as const, value: name },
  };
}
