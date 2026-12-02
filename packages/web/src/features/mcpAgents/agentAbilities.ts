import { t } from "@/i18n";
import type { WebModule } from "@/lib/modules";

/** "Check your leave, …, see your tasks and approve with a click": what Your agent says the agent does. */
export function agentAbilities(modules: readonly WebModule[]): string {
  return AND.format([
    ...modules.flatMap(({ agent }) => agent?.abilities ?? []),
    t("mcpAgents.ability.seeTasks"),
    t("mcpAgents.ability.approve"),
  ]);
}

/** "Read, ask for leave and show approvals": what an agent that may change things does. */
export function agentChanges(modules: readonly WebModule[]): string {
  return AND.format([
    t("mcpAgents.connected.read"),
    ...modules.flatMap(({ agent }) => (agent ? [agent.change] : [])),
    t("mcpAgents.connected.showApprovals"),
  ]);
}

const AND = new Intl.ListFormat("en-GB", { type: "conjunction" });
