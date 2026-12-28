import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { DocumentNode, GraphQLSchema } from "graphql";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { AgentToolRun } from "@getbroccoli/sdk/agents";
import type { PageActionResult } from "@getbroccoli/sdk/module";

import type { AgentActivityService } from "../../../../core/agentAccess";
import type { GraphqlAnswer } from "../../../../core/graphql";
import { activityRecorder, refusalOutcomeOf, refusalText } from "../callOutcome";
import type { AgentToolRegistrar } from "../mcpAgentToolInput";
import type { AgentCaller } from "../mcpAgentTools";
import {
  answered,
  failureText,
  type OperationOutcome,
  outcomeOf,
  READ_BEFORE_RETRY,
} from "./answer";
import type { AgentOperation, OperationCatalogue } from "./catalogue";
import { operationDocument, refused } from "./document";
import type { CalledFile, PrepareFile } from "./fileOperations";
import { FULL_RETURNS_LENGTH, returnedTypesOf, SHORT_RETURNS_LENGTH } from "./returnedTypes";
import { FIND_OPERATIONS, RUN_READ, RUN_WRITE } from "./toolDefinitions";
import { valuesSchemaOf } from "./valuesSchema";

/** The tools that run whichever operation they are given. */
export const RUN_TOOLS: ReadonlySet<string> = new Set(["run_read", "run_write"]);

/** The operations a call may find, and what runs one as the call's person. */
export interface OperationRunner {
  schema: GraphQLSchema;
  catalogue: OperationCatalogue;
  search: (query: string) => Promise<AgentOperation[]>;
  execute: (document: DocumentNode, variables: Record<string, unknown>) => Promise<GraphqlAnswer>;
  runPageAction: (action: string, values: unknown) => Promise<PageActionResult | null>;
  prepareFile: PrepareFile;
}

/** The characters named operations may take in full; a client cuts an answer of about 20,600. */
const MAX_FULL_LENGTH = 19_000;

interface OperationToolDependencies {
  operations: OperationRunner;
  activity: AgentActivityService;
  logger: Logger;
}

interface OperationCall {
  operation: string;
  values?: Record<string, unknown>;
  fields?: string;
  file?: CalledFile;
}

/** Adds the three tools through which an agent finds and runs everything its person can do in the app. */
export function registerOperationTools(
  server: AgentToolRegistrar,
  caller: AgentCaller,
  dependencies: OperationToolDependencies,
  run: AgentToolRun,
): void {
  server.registerTool("find_operations", FIND_OPERATIONS, ({ query }) =>
    run({
      tool: "find_operations",
      answer: async () => ({ operations: await described(dependencies.operations, query) }),
      countOf: ({ operations }) => operations.length,
    }),
  );
  server.registerTool("run_read", RUN_READ, (call) =>
    runOperation("run_read", call, caller, dependencies),
  );
  server.registerTool("run_write", RUN_WRITE, (call) =>
    runOperation("run_write", call, caller, dependencies),
  );
}

/**
 * Operations asked for by name in full, as many as fit; the rest, and what a search finds, answer
 * with a line each, which any client shows whole.
 */
async function described({ catalogue, search }: OperationRunner, query: string) {
  const named = namedIn(catalogue, query);
  if (named.length === 0) return (await search(query)).map(summaryOf);
  const maxLength = named.length === 1 ? FULL_RETURNS_LENGTH : SHORT_RETURNS_LENGTH;
  let length = 0;
  return named.map((operation, index) => {
    const full = {
      ...summaryOf(operation),
      values: valuesSchemaOf(operation),
      returns: returnedTypesOf(operation, maxLength),
    };
    length += JSON.stringify(full).length;
    return index === 0 || length <= MAX_FULL_LENGTH ? full : summaryOf(operation);
  });
}

/**
 * The operations a query names, when it holds nothing but exact names. Words with only spaces between
 * them are a search, such as "import employees", unless each has a name's dot.
 */
function namedIn(catalogue: OperationCatalogue, query: string): AgentOperation[] {
  const names = [...new Set(query.split(/[\s,]+/).filter(Boolean))];
  const isWords =
    names.length > 1 && !query.includes(",") && !names.every((name) => name.includes("."));
  if (isWords) return [];
  const named = names.flatMap((name) => catalogue.get(name) ?? []);
  return named.length === names.length ? named : [];
}

function summaryOf({ name, kind, description }: AgentOperation) {
  return { operation: name, kind, description };
}

/** Runs one operation as the call's person, and records it under the operation's own name. */
async function runOperation(
  tool: "run_read" | "run_write",
  call: OperationCall,
  caller: AgentCaller,
  { operations, activity, logger }: OperationToolDependencies,
): Promise<CallToolResult> {
  const operation = operations.catalogue.get(call.operation);
  const name = operation?.name ?? tool;
  const answer = await attempted(tool, operation, call, operations, (error) => {
    // Only names and codes: a message may quote the values the agent sent.
    const log = { tool: name, userId: caller.ctx.user?.userId };
    if (error instanceof ApplicationError) {
      logger.warn({ ...log, code: error.code }, "MCP tool refused");
    } else {
      logger.error({ ...log, error: (error as Error).name }, "MCP tool failed");
    }
  });
  // A link has run and changed nothing yet; using it records its operation.
  const isRead = tool === "run_read" || answer.isLinkOnly === true;
  await activityRecorder(activity, caller, answer.isLinkOnly ? tool : name, isRead)(answer.outcome);
  return toolResultOf(answer);
}

async function attempted(
  tool: "run_read" | "run_write",
  operation: AgentOperation | undefined,
  call: OperationCall,
  operations: OperationRunner,
  logError: (error: unknown) => void,
): Promise<OperationOutcome> {
  let hasStarted = false;
  try {
    const run = await prepared(tool, operation, call, operations);
    hasStarted = true;
    return await run();
  } catch (error) {
    logError(error);
    if (!(error instanceof ApplicationError)) {
      return { outcome: "failed_in_broccoli", message: failureText(operation?.kind ?? "read") };
    }
    const next = !hasStarted
      ? "Refused, nothing changed."
      : operation?.kind === "write"
        ? READ_BEFORE_RETRY
        : "";
    return {
      outcome: refusalOutcomeOf(error.code, error.fieldErrors),
      message: `${refusalText(error)} ${next}`.trim(),
    };
  }
}

/** How many names a call with an unknown one is answered with. */
const MAX_CLOSEST = 5;

/** Checks the call and returns what runs it; a mistake is refused here, before anything runs. */
async function prepared(
  tool: "run_read" | "run_write",
  operation: AgentOperation | undefined,
  { operation: calledName, values = {}, fields, file }: OperationCall,
  { schema, search, execute, runPageAction, prepareFile }: OperationRunner,
): Promise<() => Promise<OperationOutcome>> {
  if (!operation) {
    const found = await search(calledName);
    const closest = [...new Set(found.map(({ name }) => name))].slice(0, MAX_CLOSEST);
    const hint = closest.length > 0 ? ` Closest: ${closest.join(", ")}.` : "";
    throw refused(`There is no operation with this name.${hint} Use find_operations to find one.`);
  }
  const { name, kind } = operation;
  if (tool !== `run_${kind}`) throw refused(`${name} is a ${kind}. Use run_${kind}.`);
  if (operation.source !== "graphql" && fields !== undefined) {
    throw refused(`${name} takes no fields.`);
  }
  if (operation.source === "file_upload" || operation.source === "file_download") {
    return prepareFile(operation, values, file);
  }
  if (file) throw refused(`${name} takes no file.`);
  if (operation.source === "page_action") {
    return async () => answered(name, kind, { result: await runPageAction(name, values) });
  }
  const { document, variables } = operationDocument(schema, operation, values, fields);
  return async () => outcomeOf(operation, await execute(document, variables));
}

function toolResultOf({ outcome, content, message, image }: OperationOutcome): CallToolResult {
  const isError = outcome !== "answered_by_broccoli";
  return {
    content: [
      { type: "text", text: message ?? JSON.stringify(content) },
      ...(image ? [{ type: "image" as const, ...image }] : []),
    ],
    ...(content && { structuredContent: { ...content } }),
    ...(isError && { isError }),
  };
}
