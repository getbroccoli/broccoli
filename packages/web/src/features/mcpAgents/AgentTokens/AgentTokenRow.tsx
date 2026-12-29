import { Key } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { AgentTokensQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { agentTokenExpiry } from "./agentTokenExpiry";
import { AGENT_TOKEN_ACCESS_LABELS } from "./agentTokenText";
import { lastUsedTime } from "../YourAgentPage/agentActivityTime";

type Token = AgentTokensQuery["myAgentTokens"]["edges"][number]["node"];
type Area = AgentTokensQuery["agentTokenOptions"]["areas"][number];

type Props = {
  token: Token;
  /** Every area a token may reach, by its name; an area a token keeps after its module is off shows its id. */
  areas: readonly Area[];
  onRevoke: () => void;
};

/** One token: what it reaches, its access and expiry, when it last called, and Revoke. */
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
        <p className="text-[12.5px] text-muted-foreground">
          {areaNames(token.modules, areas).join(", ")}
          {" · "}
          {t(AGENT_TOKEN_ACCESS_LABELS[token.access])}
          {token.permissions.includes("PUBLISH") && ` · ${t("mcpAgents.tokens.canPublish")}`}
        </p>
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

function areaNames(modules: readonly string[], areas: readonly Area[]): string[] {
  return modules.map((id) => areas.find((area) => area.id === id)?.name ?? id);
}
