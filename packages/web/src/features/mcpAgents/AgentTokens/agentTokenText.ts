import type { AgentTokenAccess, AgentTokensQuery } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

type Token = AgentTokensQuery["myAgentTokens"]["edges"][number]["node"];
type Area = AgentTokensQuery["agentTokenOptions"]["areas"][number];

/** The area whose tools publishing belongs to: the server refuses PUBLISH without it. */
export const SANDBOXES_AREA = "sandboxes";

/** How a token's access to an area reads in the list and the create dialog. */
export const AGENT_TOKEN_ACCESS_LABELS: Record<AgentTokenAccess, MessageKey> = {
  READ_ONLY: "mcpAgents.tokens.accessReadOnly",
  READ_AND_WRITE: "mcpAgents.tokens.accessReadAndWrite",
};

/** What a token reaches with which access; an area whose module is off shows its id. */
export function agentTokenAreas(
  { areas, permissions }: Pick<Token, "areas" | "permissions">,
  options: readonly Pick<Area, "id" | "name">[],
): string {
  return areas
    .map(({ id, access }) => {
      const name = options.find((option) => option.id === id)?.name ?? id;
      const text = `${name} · ${t(AGENT_TOKEN_ACCESS_LABELS[access])}`;
      return id === SANDBOXES_AREA && permissions.includes("PUBLISH")
        ? `${text} · ${t("mcpAgents.tokens.canPublish")}`
        : text;
    })
    .join(", ");
}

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
  "areas:required": "mcpAgents.tokens.areasRequired",
  "areas:invalid": "mcpAgents.tokens.areasInvalid",
  "expiresInDays:invalid": "mcpAgents.tokens.expiryInvalid",
  "permissions:needs_sandboxes": "mcpAgents.tokens.publishNeedsSandboxes",
  "permissions:not_allowed": "mcpAgents.tokens.publishOwnerOnly",
};
