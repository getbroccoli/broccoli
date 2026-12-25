import type { AgentPluginClient } from "@/__generated__/graphql";

/** The chat apps a person connects from their own website. */
export const AGENT_APPS: Record<
  AgentPluginClient,
  { name: string; connectUrl: string; chatUrl: string; testPrompt: string }
> = {
  CLAUDE: {
    name: "Claude",
    connectUrl: "https://claude.ai/customize/connectors",
    chatUrl: "https://claude.ai/new",
    testPrompt: "Who am I in Broccoli?",
  },
  CHATGPT: {
    name: "ChatGPT",
    connectUrl: "https://chatgpt.com/plugins",
    chatUrl: "https://chatgpt.com/",
    testPrompt: "@Broccoli Who am I in Broccoli?",
  },
};

/** The chat app behind the name a connected agent gave itself; null for a coding agent or an unknown one. */
export function agentAppOf(clientName: string): AgentPluginClient | null {
  if (/^chatgpt\b/i.test(clientName)) return "CHATGPT";
  if (/^claude(\.ai)?$/i.test(clientName)) return "CLAUDE";
  return null;
}
