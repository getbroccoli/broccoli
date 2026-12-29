import type { AgentActivityOutcome } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { agentParts } from "./agentParts";

type AgentCall = { tool: string; resultCount?: number | null };
type AgentCaller = { clientName: string | null; tokenName: string | null };

/** How a call reads in the list: who made it, and what Broccoli did. */
export interface AgentActivityCaller {
  key: string;
  label: string;
}

/** Who made a call: the token by its name, or the connected agent. */
export function agentActivityAgent({ clientName, tokenName }: AgentCaller): string {
  return tokenName ?? clientName ?? t("mcpAgents.unnamedClient");
}

/** A caller's stable key and label: a token, a connected agent, or an unnamed agent. */
export function agentActivityCaller(caller: AgentCaller): AgentActivityCaller {
  return {
    key: caller.tokenName ? `token:${caller.tokenName}` : `client:${caller.clientName ?? ""}`,
    label: agentActivityAgent(caller),
  };
}

/** What the agent did, in the person's words; never what it read or asked. */
export function agentActivityLabel({ tool, resultCount }: AgentCall): string {
  switch (tool) {
    case "who_am_i":
      return t("mcpAgents.activity.whoAmI");
    case "sandbox_module_guide":
      return t("mcpAgents.activity.moduleGuide");
    case "find_operations":
      return t("mcpAgents.activity.findOperations");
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
      return moduleToolLabel(tool) ?? operationLabel(tool) ?? t("mcpAgents.activity.otherTool");
  }
}

/** The word shown on a row after its action, or nothing for an answered read. */
export function agentActivityRowWord({
  outcome,
  readOnly,
}: {
  outcome: AgentActivityOutcome;
  readOnly: boolean;
}): string {
  switch (outcome) {
    case "ANSWERED_BY_BROCCOLI":
      return readOnly ? "" : t("mcpAgents.activity.changed");
    case "REFUSED_BY_BROCCOLI":
      return t("mcpAgents.activity.notAllowed");
    case "MISTAKE_IN_AGENT_CALL":
      return t("mcpAgents.activity.invalidRequest");
    case "FAILED_IN_BROCCOLI":
      return t("mcpAgents.activity.failed");
  }
}

/** The result word shown on a row's detail line. */
export function agentActivityDetailWord(outcome: AgentActivityOutcome): string {
  switch (outcome) {
    case "ANSWERED_BY_BROCCOLI":
      return t("mcpAgents.activity.done");
    case "REFUSED_BY_BROCCOLI":
      return t("mcpAgents.activity.notAllowed");
    case "MISTAKE_IN_AGENT_CALL":
      return t("mcpAgents.activity.invalidRequest");
    case "FAILED_IN_BROCCOLI":
      return t("mcpAgents.activity.failed");
  }
}

/** What a polite live region says when a batch of new calls arrives. */
export function agentActivityAnnouncement(count: number): string {
  if (count <= 0) return "";
  return count === 1
    ? t("mcpAgents.activity.newCall")
    : t("mcpAgents.activity.newCalls", { count: String(count) });
}

/** An operation in words, such as "Time off: change type"; a tool, whose name has `_`, is none. */
function operationLabel(name: string): string | undefined {
  if (name.includes("_")) return undefined;
  const words = name
    .split(".")
    .slice(-2) // A module's own name may have dots, such as "acme.parking".
    .join(": ")
    .replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)
    .replace(/^my /, "your ")
    .replace(/\b(ai|mcp|url)\b/g, (short) => short.toUpperCase());
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A module's label for its tool, whether the build runs it or not: past calls stay readable. */
function moduleToolLabel(tool: string): string | undefined {
  return agentParts
    .allParts()
    .map(({ toolLabels }) => toolLabels[tool])
    .find((label) => label !== undefined);
}
