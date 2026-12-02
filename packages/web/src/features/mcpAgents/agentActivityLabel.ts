import { t } from "@/i18n";
import { registeredWebModules } from "@/lib/modules";

type AgentCall = { tool: string; resultCount?: number | null };

/** What the agent did, in the person's words; never what it read or asked. */
export function agentActivityLabel({ tool, resultCount }: AgentCall): string {
  switch (tool) {
    case "who_am_i":
      return t("mcpAgents.activity.whoAmI");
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
  return registeredWebModules()
    .map(({ agent }) => agent?.toolLabels[tool])
    .find((label) => label !== undefined);
}
