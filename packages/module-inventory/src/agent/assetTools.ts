import { agentTool, agentToolPart, type AgentToolPart } from "@getbroccoli/sdk/agents";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { RecordPort, Records } from "@getbroccoli/sdk/records";

import { FIND_ASSETS, LIST_MY_ASSETS } from "./assetToolDefinitions";
import { createAssetAgentToolService } from "./assetToolService";

const INSTRUCTION =
  "Act as the person. List the assets they hold with inventory_list_my_assets. To find an asset or who holds it, call inventory_find_assets with its tag, serial number or model name. These tools only read: if you have find_operations, whoever manages assets can hand one out with inventory.handOut and take one back with inventory.takeBack.";

/** The person's inventory tools. Both only read, and only with the read scope. */
export function inventoryAgentTools(dependencies: {
  records: Records;
  employees: Employees;
  assets: Pick<RecordPort, "list">;
}): AgentToolPart {
  const assets = createAssetAgentToolService(dependencies);
  return agentToolPart({
    instruction: INSTRUCTION,
    tools: [
      agentTool({
        ...LIST_MY_ASSETS,
        name: "inventory_list_my_assets",
        scope: "broccoli:read",
        answer: assets.listMyAssets,
      }),
      agentTool({
        ...FIND_ASSETS,
        name: "inventory_find_assets",
        scope: "broccoli:read",
        answer: assets.findAssets,
      }),
    ],
  });
}
