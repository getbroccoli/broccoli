import { t } from "@/i18n";

import { isWellFormedOnlyRecords } from "./grantExtras";
import { ACTION_LABELS, LIST, SCOPE_LABELS } from "./profileCoverage";
import type { ProfileGrant } from "./profileGrid";

/** One catalog object as a grant label reads its property's value labels. */
export type LabelObject = {
  object: string;
  property?: {
    name: string;
    values: readonly { value: string; label: string; sensitive: boolean }[];
  } | null;
};

/** A restricted grant's row: its actions, scope and the value labels its restriction names. */
export function restrictedGrantLabel(
  grant: ProfileGrant,
  objects: readonly LabelObject[],
): string {
  const property = objects.find((one) => one.object === grant.object)?.property;
  const values = restrictedValues(grant).map(
    (value) => property?.values.find((one) => one.value === value)?.label ?? value,
  );
  const restriction = t("settings.permissions.grant.restriction", { values: LIST.format(values) });
  return `${grantActions(grant)} · ${t(SCOPE_LABELS[grant.scope])} · ${restriction}`;
}

/** An other grant's row: its actions and scope, saying when a malformed or empty restriction is stored. */
export function otherGrantLabel(grant: ProfileGrant): string {
  const base = `${grantActions(grant)} · ${t(SCOPE_LABELS[grant.scope])}`;
  if (grant.onlyRecords === undefined || isWellFormedOnlyRecords(grant.onlyRecords)) return base;
  return `${base} · ${t("settings.permissions.grant.unknownRestriction")}`;
}

function grantActions(grant: ProfileGrant): string {
  return grant.actions.map((action) => t(ACTION_LABELS[action])).join(", ");
}

function restrictedValues(grant: ProfileGrant): readonly string[] {
  const onlyRecords = grant.onlyRecords ?? {};
  const key = Object.keys(onlyRecords)[0];
  return key === undefined ? [] : (onlyRecords[key] ?? []);
}
