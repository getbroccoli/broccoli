import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { RecordPort, Records } from "@getbroccoli/sdk/records";

import { FIND_ASSETS, LIST_MY_ASSETS } from "./assetToolDefinitions";
import { createAssetAgentToolService } from "./assetToolService";

const INSTRUCTION =
  "Act as the person. List the assets they hold with inventory_list_my_assets. To find an asset or who holds it, call inventory_find_assets with its tag, serial number or model name. Handing out, taking back and editing assets are not available to you.";

/** The person's inventory tools. Both only read, and only with the read scope. */
export function inventoryAgentTools(dependencies: {
  records: Records;
  employees: Employees;
  assets: Pick<RecordPort, "list">;
}): AgentToolPart {
  const assets = createAssetAgentToolService(dependencies);
  return {
    instruction: INSTRUCTION,
    scopes: {
      inventory_list_my_assets: { scope: "broccoli:read" },
      inventory_find_assets: { scope: "broccoli:read" },
    },
    register(server, ctx, run) {
      server.registerTool("inventory_list_my_assets", LIST_MY_ASSETS, () =>
        run({
          tool: "inventory_list_my_assets",
          answer: () => assets.listMyAssets(ctx),
        }),
      );
      server.registerTool("inventory_find_assets", FIND_ASSETS, (input) =>
        run({
          tool: "inventory_find_assets",
          answer: () => assets.findAssets(ctx, input),
        }),
      );
    },
  };
}
