import { t } from "@/i18n";

import { actionLabel, LIST, scopeLabel } from "./grantWords";
import { moduleNameOfProfile } from "./moduleName";
import { objectLabel } from "./objectLabel";

export { moduleNameOfProfile } from "./moduleName";

/** A module core grant's row: its actions, scope, object and the module it comes from. */
export function coreGrantLabel(
  grant: { object: string; actions: readonly string[]; scope: string },
  profileKey: string,
): string {
  const actions = grant.actions.map((action) => actionLabel(action)).join(", ");
  const from = t("settings.permissions.coreGrants.from", {
    module: moduleNameOfProfile(profileKey),
  });
  return `${actions} · ${scopeLabel(grant.scope)} · ${objectLabel(grant.object)} · ${from}`;
}

/** A profile's core grants as its coverage line: their object labels and the module they come from. */
export function coreGrantsCoverage(
  coreGrants: readonly { object: string }[],
  profileKey: string,
): string | null {
  if (coreGrants.length === 0) return null;
  const labels = [...new Set(coreGrants.map(({ object }) => objectLabel(object)))];
  const from = t("settings.permissions.coreGrants.from", {
    module: moduleNameOfProfile(profileKey),
  });
  return `${LIST.format(labels)} · ${from}`;
}
