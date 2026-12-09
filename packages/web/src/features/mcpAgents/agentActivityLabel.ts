import { t } from "@/i18n";

import { agentParts } from "./agentParts";

type AgentCall = { tool: string; resultCount?: number | null };
type AgentCaller = { clientName: string | null; tokenName: string | null };

/** Who a call belongs to: the person and their token, or the connected agent. */
export function agentActivityAgent({ clientName, tokenName }: AgentCaller, person: string): string {
  if (tokenName) return t("mcpAgents.activity.viaToken", { person, token: tokenName });
  return clientName ?? t("mcpAgents.unnamedClient");
}

/** What the agent did, in the person's words; never what it read or asked. */
export function agentActivityLabel({ tool, resultCount }: AgentCall): string {
  switch (tool) {
    case "who_am_i":
      return t("mcpAgents.activity.whoAmI");
    case "sandbox_module_guide":
      return t("mcpAgents.activity.moduleGuide");
    case "find_people":
      return resultCount === null || resultCount === undefined
        ? t("mcpAgents.activity.findPeople")
        : t("mcpAgents.activity.findPeopleFound", { count: String(resultCount) });
    case "list_my_tasks":
      return resultCount === null || resultCount === undefined
        ? t("mcpAgents.activity.listMyTasks")
        : t("mcpAgents.activity.listMyTasksFound", { count: String(resultCount) });
    case "show_approval":
      return t("mcpAgents.activity.showApproval");
    case "decide_approval":
      return t("mcpAgents.activity.decideApproval");
    default:
      return moduleToolLabel(tool) ?? t("mcpAgents.activity.otherTool", { tool });
  }
}

/** A module's label for its tool, whether the build runs it or not: past calls stay readable. */
function moduleToolLabel(tool: string): string | undefined {
  return agentParts
    .allParts()
    .map(({ toolLabels }) => toolLabels[tool])
    .find((label) => label !== undefined);
}
