import { type GraphQLField, type GraphQLSchema, isNonNullType, isObjectType } from "graphql";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";

import type { FileOperation } from "../../../../core/files";

/** Everything the app can do through GraphQL, a page's button or a file, by the name an agent calls it. */
export type OperationCatalogue = ReadonlyMap<string, AgentOperation>;

export type AgentOperation = GraphqlOperation | PageActionOperation | FileOperation;

interface NamedOperation {
  /** Such as `expenses.update`, `myExpenseClaims` or `inventory.handOut`. */
  name: string;
  kind: "read" | "write";
  description: string;
}

export interface GraphqlOperation extends NamedOperation {
  source: "graphql";
  /** The fields from the operation's root to `field`, such as `["expenses", "update"]`. */
  path: readonly string[];
  field: GraphQLField<unknown, unknown>;
}

export interface PageActionOperation extends NamedOperation {
  source: "page_action";
  params: PageActionRegistration<unknown>["params"];
}

export type PageActions = Readonly<
  Record<string, Pick<PageActionRegistration<unknown>, "params" | "shownWhen">>
>;

/** Runs a page action by its name; each one is listed as its own operation instead. */
const PAGE_ACTION_MUTATION = "appPages.call";

/** Lists every query, mutation, page action and file operation; refuses two that share a name, as a call names only one. */
export function createOperationCatalogue(
  schema: GraphQLSchema,
  pageActions: PageActions,
  fileOperations: readonly FileOperation[] = [],
): OperationCatalogue {
  const catalogue = new Map<string, AgentOperation>();
  for (const operation of [
    ...queries(schema),
    ...mutations(schema),
    ...actions(pageActions),
    ...fileOperations.map(withMaxSize),
  ]) {
    if (operation.name === PAGE_ACTION_MUTATION) continue;
    if (catalogue.has(operation.name)) {
      throw new Error(`Two operations are named ${operation.name}`);
    }
    catalogue.set(operation.name, operation);
  }
  return catalogue;
}

function queries(schema: GraphQLSchema): GraphqlOperation[] {
  return fieldsOf(schema.getQueryType()).map((field) => graphqlOperation("read", [field]));
}

/** A mutation sits in its module's namespace, unless `@directMutation` puts it at the root. */
function mutations(schema: GraphQLSchema): GraphqlOperation[] {
  return fieldsOf(schema.getMutationType()).flatMap((root) =>
    isDirectMutation(root)
      ? [graphqlOperation("write", [root])]
      : fieldsOf(root.type).map((field) => graphqlOperation("write", [root, field])),
  );
}

function actions(pageActions: PageActions): PageActionOperation[] {
  return Object.entries(pageActions).map(([name, { params, shownWhen }]) => ({
    source: "page_action",
    name,
    kind: "write",
    description: [
      `The ${name.slice(name.lastIndexOf(".") + 1)} button of a page in the ${name.slice(0, name.lastIndexOf("."))} module.`,
      ...(shownWhen
        ? [
            `Runs only while ${shownWhen.field} of the ${shownWhen.recordType} in ${shownWhen.recordIdParam} is ${shownWhen.values.join(" or ")}.`,
          ]
        : []),
    ].join(" "),
    params,
  }));
}

/** Says the largest file an upload takes, as its service refuses a larger one. */
function withMaxSize(operation: FileOperation): FileOperation {
  if (operation.source === "file_download") return operation;
  const { description, maxBytes } = operation;
  return {
    ...operation,
    description: `${description} Takes a file of at most ${megabytesOf(maxBytes)}.`,
  };
}

export function megabytesOf(bytes: number): string {
  return `${bytes / (1024 * 1024)} MB`;
}

function graphqlOperation(
  kind: "read" | "write",
  fields: GraphQLField<unknown, unknown>[],
): GraphqlOperation {
  const path = fields.map(({ name }) => name);
  const field = fields.at(-1)!;
  return {
    source: "graphql",
    name: path.join("."),
    kind,
    description: field.description ?? "",
    path,
    field,
  };
}

function isDirectMutation(field: GraphQLField<unknown, unknown>): boolean {
  return field.astNode?.directives?.some(({ name }) => name.value === "directMutation") ?? false;
}

function fieldsOf(type: unknown): GraphQLField<unknown, unknown>[] {
  const object = isNonNullType(type) ? type.ofType : type;
  return isObjectType(object) ? Object.values(object.getFields()) : [];
}
