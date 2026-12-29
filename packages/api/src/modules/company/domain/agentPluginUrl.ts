export type AgentPluginClient = "CHATGPT" | "CLAUDE";

/** Only share a provider's plugin page. Sign-in links, queries and fragments can carry secrets. */
export function parseAgentPluginUrl(client: AgentPluginClient, raw: string): string | null {
  const link = raw.trim();
  const pattern =
    client === "CHATGPT"
      ? /^https:\/\/chatgpt\.com\/plugins\/[\w-]+(?:\/[\w-]+)?\/?$/
      : /^https:\/\/claude\.ai\/customize\/plugins\/(?!(?:id|shared)\/?$)(?:id\/|shared\/)?[\w-]+(?:(?:@|%40)[\w.-]+)?\/?$/;
  return link.length <= MAX_LINK_LENGTH && pattern.test(link) ? link : null;
}

/** Keep links stored in company history within a typical browser URL limit. */
const MAX_LINK_LENGTH = 2048;
