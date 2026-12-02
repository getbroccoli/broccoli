import { t } from "@/i18n";

import { WRITE_SCOPE } from "./consentKind";

/**
 * What the Allow page promises about an agent asking for these scopes, with what each module's
 * part lets it change; it never decides alone.
 */
export function allowPromises(
  scopes: ReadonlySet<string>,
  writePromises: readonly string[],
): string[] {
  return [
    t("mcpAgents.allow.reads"),
    ...(scopes.has(WRITE_SCOPE)
      ? [...writePromises, t("mcpAgents.allow.youDecide")]
      : [t("mcpAgents.allow.neverApproves")]),
    t("mcpAgents.allow.disconnect"),
  ];
}
