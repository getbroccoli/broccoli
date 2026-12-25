import type { ServerResponse } from "node:http";

import type { AppPageService } from "../../../../core/appPages";
import type { GraphqlRunner } from "../../../../core/moduleManifest";
import type { AgentCaller } from "../mcpAgentTools";
import { createOperationCatalogue, type OperationCatalogue } from "./catalogue";
import type { OperationRunner } from "./operationTools";
import { createOperationSearch } from "./search";

/** Every operation of the app, and what runs them as the person behind one call. */
export interface AgentOperations {
  catalogue: OperationCatalogue;
  /** `response` is the call's own, whose end a restart that the operation asks for waits for. */
  runnerFor: (caller: AgentCaller, response: ServerResponse) => OperationRunner;
}

/** Lists the composed schema's operations and the pages' actions once; refuses the start when two share a name. */
export function createAgentOperations(
  { schema, execute }: GraphqlRunner,
  appPages: Pick<AppPageService, "actions" | "call">,
): AgentOperations {
  const catalogue = createOperationCatalogue(schema, appPages.actions());
  const search = createOperationSearch(catalogue);
  return {
    catalogue,
    runnerFor: ({ ctx, origin }, response) => ({
      schema,
      catalogue,
      search,
      execute: (document, variables) =>
        execute({ document, variables, security: ctx, publicOrigin: origin, response }),
      runPageAction: (action, values) => appPages.call(ctx, { action, values }),
    }),
  };
}
