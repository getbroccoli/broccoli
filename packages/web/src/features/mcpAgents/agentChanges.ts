import { t } from "@/i18n";

import type { AgentPart } from "@getbroccoli/web-sdk/agents";

/** "read, ask for leave and change anything you can": what an agent that may change things does. */
export function agentChanges(parts: readonly AgentPart[]): string {
  return AND.format([
    t("mcpAgents.connected.read"),
    ...parts.flatMap(({ change }) => change ?? []),
    t("mcpAgents.connected.changeAnything"),
  ]);
}

const AND = new Intl.ListFormat("en-GB", { type: "conjunction" });
