import { t } from "@/i18n";
import { wordsOfId } from "@/lib/sentenceCase";

import { actionLabel, LIST, scopeLabel } from "./grantWords";
import { moduleNameOfProfile } from "./moduleName";
import { objectLabel } from "./objectLabel";

export { moduleNameOfProfile } from "./moduleName";

/** A module core grant's row: its actions, scope, object, any sensitive fields and the module it comes from. */
export function coreGrantLabel(
  grant: {
    object: string;
    actions: readonly string[];
    scope: string;
    sensitiveFields?: readonly string[] | null;
  },
  profileKey: string,
): string {
  const actions = grant.actions.map((action) => actionLabel(action)).join(", ");
  const from = t("settings.permissions.coreGrants.from", {
    module: moduleNameOfProfile(profileKey),
  });
  const reached = [objectLabel(grant.object), ...(grant.sensitiveFields ?? []).map(wordsOfId)];
  return `${actions} · ${scopeLabel(grant.scope)} · ${reached.join(", ")} · ${from}`;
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
