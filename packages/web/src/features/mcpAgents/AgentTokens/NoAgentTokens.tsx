import { Key } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import { t } from "@/i18n";

/** No tokens yet, with the way to Your agent for people who only want Claude or ChatGPT. */
export function NoAgentTokens() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border px-6 py-10 text-center text-sm">
      <span className="grid size-7 place-items-center rounded-lg bg-muted text-muted-foreground">
        <Key size={16} aria-hidden />
      </span>
      <div>
        <p className="font-semibold">{t("mcpAgents.tokens.empty")}</p>
        <p className="text-muted-foreground">
          {t("mcpAgents.tokens.emptyAgent")}{" "}
          <Link to="/agent" className="text-foreground underline underline-offset-2">
            {t("mcpAgents.tokens.emptyAgentLink")}
          </Link>
          {t("mcpAgents.tokens.emptyAgentEnd")}
        </p>
      </div>
    </div>
  );
}
