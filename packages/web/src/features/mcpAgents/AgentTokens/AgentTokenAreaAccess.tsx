import { cn } from "@getbroccoli/web-sdk/ui";

import type { AgentTokenAccess, AgentTokensQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { AGENT_TOKEN_ACCESS_LABELS } from "./agentTokenText";

type Props = {
  area: AgentTokensQuery["agentTokenOptions"]["areas"][number];
  access: AgentTokenAccess;
  onChange: (access: AgentTokenAccess) => void;
};

/** What the token may do in a ticked area: a choice, or plain text where the area offers one access. */
export function AgentTokenAreaAccess({ area, access, onChange }: Props) {
  if (area.accessChoices.length === 1) {
    return (
      // Lines up under the matching side of the other areas' choice.
      <span
        className={cn(
          "text-center text-muted-foreground",
          access === "READ_ONLY" ? "sm:mr-32.5 sm:w-24" : "sm:mr-0.5 sm:w-32",
        )}
      >
        {t(AGENT_TOKEN_ACCESS_LABELS[access])}
      </span>
    );
  }
  return (
    <div
      role="radiogroup"
      aria-label={t("mcpAgents.tokens.areaAccess", { area: area.name })}
      className="flex rounded-lg bg-muted p-0.5 max-sm:mb-1.5 max-sm:w-full"
    >
      {area.accessChoices.map((option) => (
        <label
          key={option}
          className={cn(
            "cursor-pointer rounded-md py-1.5 text-center font-medium transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50 max-sm:flex-1 max-sm:py-2.5",
            option === "READ_ONLY" ? "sm:w-24" : "sm:w-32",
            access === option
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <input
            type="radio"
            name={`agent-token-access-${area.id}`}
            value={option}
            checked={access === option}
            onChange={() => onChange(option)}
            className="sr-only"
          />
          {t(AGENT_TOKEN_ACCESS_LABELS[option])}
        </label>
      ))}
    </div>
  );
}
