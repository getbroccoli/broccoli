import type { ServerResponse } from "node:http";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";

import type { AppPageService } from "../../../../core/appPages";
import type { FileOperation } from "../../../../core/files";
import type { GraphqlRunner } from "../../../../core/moduleManifest";
import type { AgentFileLinkService } from "../../app";
import type { AgentCaller } from "../mcpAgentTools";
import { createOperationCatalogue, type OperationCatalogue } from "./catalogue";
import { type CountFileRun, createFileRunLimit, fileOperationsOf } from "./fileOperations";
import type { OperationRunner } from "./operationTools";
import { createOperationSearch } from "./search";

/** Every operation of the app, and what runs them as the person behind one call. */
export interface AgentOperations {
  catalogue: OperationCatalogue;
  /** What the route behind the one-time file links needs. */
  files: { links: AgentFileLinkService; countRun: CountFileRun };
  /** `response` is the call's own, whose end a restart that the operation asks for waits for. */
  runnerFor: (caller: AgentCaller, response: ServerResponse) => OperationRunner;
}

/** What else the app has: files its operations send or get, and the record types an agent can list. */
export interface AgentOperationSources {
  operations: readonly FileOperation[];
  links: AgentFileLinkService;
  recordTypes: RecordTypeRegistry;
}

/** Lists the operations of the composed schema, the pages' actions and the files once; refuses the start when two share a name. */
export function createAgentOperations(
  { schema, execute }: GraphqlRunner,
  appPages: Pick<AppPageService, "actions" | "call">,
  { operations, links, recordTypes }: AgentOperationSources,
): AgentOperations {
  const catalogue = createOperationCatalogue(schema, appPages.actions(), operations);
  const search = createOperationSearch(catalogue, recordTypes);
  const countRun = createFileRunLimit();
  return {
    catalogue,
    files: { links, countRun },
    runnerFor: (caller, response) => ({
      schema,
      catalogue,
      search,
      execute: (document, variables) =>
        execute({
          document,
          variables,
          security: caller.ctx,
          publicOrigin: caller.origin,
          response,
        }),
      runPageAction: (action, values) => appPages.call(caller.ctx, { action, values }),
      prepareFile: fileOperationsOf(caller, links, countRun),
    }),
  };
}
