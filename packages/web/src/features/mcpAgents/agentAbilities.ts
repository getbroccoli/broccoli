import { t } from "@/i18n";

import type { AgentPart } from "@getbroccoli/web-sdk/agents";

/** "Check your leave, …, see your tasks and approve with a click": what Your agent says the agent does. */
export function agentAbilities(parts: readonly AgentPart[]): string {
  return AND.format([
    ...parts.flatMap(({ abilities }) => abilities),
    t("mcpAgents.ability.seeTasks"),
    t("mcpAgents.ability.approve"),
  ]);
}

/** "Read, ask for leave and show approvals": what an agent that may change things does. */
export function agentChanges(parts: readonly AgentPart[]): string {
  return AND.format([
    t("mcpAgents.connected.read"),
    ...parts.map(({ change }) => change),
    t("mcpAgents.connected.showApprovals"),
  ]);
}

const AND = new Intl.ListFormat("en-GB", { type: "conjunction" });
