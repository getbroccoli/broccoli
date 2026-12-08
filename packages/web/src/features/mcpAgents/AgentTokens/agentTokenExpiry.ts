import { t } from "@/i18n";

const DAY_MS = 24 * 60 * 60 * 1000;

/** When a token stops working, as "Expires in 12 days" or "Expired". */
export function agentTokenExpiry(expiresAt: string, now: Date): string {
  const remaining = Date.parse(expiresAt) - now.getTime();
  if (remaining <= 0) return t("mcpAgents.tokens.expired");
  return t("mcpAgents.tokens.expiresIn", {
    days: String(Math.ceil(remaining / DAY_MS)),
  });
}
