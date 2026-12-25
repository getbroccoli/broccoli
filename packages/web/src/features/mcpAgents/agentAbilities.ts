import { t } from "@/i18n";

import type { AgentPart } from "@getbroccoli/web-sdk/agents";

/** "Check your leave, …, see your tasks, approve requests and more": what Your agent says the agent does. */
export function agentAbilities(parts: readonly AgentPart[]): string {
  return AND.format([
    ...parts.flatMap(({ abilities }) => abilities),
    t("mcpAgents.ability.seeTasks"),
    t("mcpAgents.ability.approve"),
    t("mcpAgents.ability.more"),
  ]);
}

/** "Read, ask for leave and change anything you can": what an agent that may change things does. */
export function agentChanges(parts: readonly AgentPart[]): string {
  return AND.format([
    t("mcpAgents.connected.read"),
    ...parts.map(({ change }) => change),
    t("mcpAgents.connected.changeAnything"),
  ]);
}

const AND = new Intl.ListFormat("en-GB", { type: "conjunction" });
