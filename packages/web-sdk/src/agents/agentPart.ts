/** What a module lets a person's connected agent do, as Your agent and the Allow page say it. */
export interface AgentPart {
  /** @deprecated Shown nowhere; leave it out. */
  prompts?: string[];
  /** @deprecated Shown nowhere; leave it out. */
  abilities?: string[];
  /** What an agent that may change things changes with the module, as a phrase after "Can read,"; without it, only "change anything you can" covers it. */
  change?: string;
  /** What the Allow page promises an agent that may change things does with the module, if it needs saying. */
  writePromise?: string;
  /** How a call of each of its tools reads in the person's activity, by tool name. */
  toolLabels: Record<string, string>;
}
