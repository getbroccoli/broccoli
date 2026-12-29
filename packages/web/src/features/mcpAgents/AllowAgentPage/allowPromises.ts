import { t } from "@/i18n";

import { WRITE_SCOPE } from "./consentKind";

/**
 * What the Allow page promises about an agent asking for these scopes, with what each module's
 * part lets it change and whether the person may build modules.
 */
export function allowPromises(
  scopes: ReadonlySet<string>,
  writePromises: readonly string[],
  canDevelopModules: boolean,
): string[] {
  return [
    t("mcpAgents.allow.reads"),
    ...(scopes.has(WRITE_SCOPE)
      ? [
          t("mcpAgents.allow.writes"),
          ...writePromises,
          ...(canDevelopModules ? [t("mcpAgents.allow.builds")] : []),
        ]
      : [t("mcpAgents.allow.readsOnly")]),
    t("mcpAgents.allow.disconnect"),
  ];
}
