import { extensionPoint } from "@/lib/modules";

/** What a module lets a person's connected agent do, as Your agent and the Allow page say it. */
export interface AgentPart {
  /** Prompts on Your agent to paste into the agent, before the built-in ones. */
  prompts: string[];
  /** What Your agent says the agent does with the module, as phrases after "act as you:". */
  abilities: string[];
  /** What an agent that may change things changes with the module, as a phrase after "Can read,". */
  change: string;
  /** What the Allow page promises an agent that may change things does with the module. */
  writePromise: string;
  /** How a call of each of its tools reads in the person's activity, by tool name. */
  toolLabels: Record<string, string>;
}

/** Modules' parts of what a person's connected agent does. */
export const agentParts = extensionPoint<AgentPart>("Your agent");
