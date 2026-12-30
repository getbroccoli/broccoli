import { Key } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { AgentTokensQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { agentTokenExpiry } from "./agentTokenExpiry";
import { agentTokenAreas } from "./agentTokenText";
import { lastUsedTime } from "../YourAgentPage/agentActivityTime";

type Props = {
  token: AgentTokensQuery["myAgentTokens"]["edges"][number]["node"];
  /** Every area a token may reach, by its name. */
  areas: AgentTokensQuery["agentTokenOptions"]["areas"];
  onRevoke: () => void;
};

/** One token: what it reaches with which access, its expiry, when it last called, and Revoke. */
export function AgentTokenRow({ token, areas, onRevoke }: Props) {
  const now = new Date();
  const expired = Date.parse(token.expiresAt) <= now.getTime();
  return (
    <li className="flex items-start gap-3 p-4">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
        <Key size={16} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium [overflow-wrap:anywhere]">{token.name}</p>
        <p className="text-[12.5px] text-muted-foreground">{agentTokenAreas(token, areas)}</p>
        <p className="text-[12.5px] text-muted-foreground">
          <span className={expired ? "text-destructive" : undefined}>
            {agentTokenExpiry(token.expiresAt, now)}
          </span>
          {" · "}
          {token.lastUsedAt
            ? t("mcpAgents.tokens.lastUsed", { when: lastUsedTime(token.lastUsedAt, now) })
            : t("mcpAgents.tokens.neverUsed")}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="shrink-0 max-sm:h-11"
        aria-label={t("mcpAgents.tokens.revokeNamed", { name: token.name })}
        onClick={onRevoke}
      >
        {t("mcpAgents.tokens.revoke")}
      </Button>
    </li>
  );
}
