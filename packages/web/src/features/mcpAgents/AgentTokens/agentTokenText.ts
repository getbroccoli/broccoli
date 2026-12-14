import type { AgentTokenAccess } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

/** How a token's access reads in the list and the create dialog. */
export const AGENT_TOKEN_ACCESS_LABELS: Record<AgentTokenAccess, MessageKey> = {
  READ_ONLY: "mcpAgents.tokens.accessReadOnly",
  READ_AND_WRITE: "mcpAgents.tokens.accessReadAndWrite",
};

/** Why the server refused a new token, in the person's words; null when it gave no field error. */
export function createAgentTokenError(
  error: { fields: readonly { field: string; code: string }[] } | null,
): string | null {
  if (!error) return null;
  for (const { field, code } of error.fields) {
    const message = REFUSAL_MESSAGES[`${field}:${code}`];
    if (message) return t(message);
  }
  return t("mcpAgents.tokens.createFailed");
}

const REFUSAL_MESSAGES: Record<string, MessageKey> = {
  "name:required": "mcpAgents.tokens.nameRequired",
  "name:taken": "mcpAgents.tokens.nameTaken",
  "name:too_long": "mcpAgents.tokens.nameTooLong",
  "modules:required": "mcpAgents.tokens.modulesRequired",
  "modules:invalid": "mcpAgents.tokens.modulesInvalid",
  "expiresInDays:invalid": "mcpAgents.tokens.expiryInvalid",
  "permissions:needs_write": "mcpAgents.tokens.publishNeedsWrite",
  "permissions:needs_sandboxes": "mcpAgents.tokens.publishNeedsSandboxes",
  "permissions:not_allowed": "mcpAgents.tokens.publishOwnerOnly",
};
