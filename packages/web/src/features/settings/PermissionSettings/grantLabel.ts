import { t } from "@/i18n";

import { isWellFormedOnlyRecords } from "./grantExtras";
import { actionLabel, LIST, scopeLabel } from "./grantWords";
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
export function restrictedGrantLabel(grant: ProfileGrant, objects: readonly LabelObject[]): string {
  const property = objects.find((one) => one.object === grant.object)?.property;
  const values = restrictedValues(grant).map(
    (value) => property?.values.find((one) => one.value === value)?.label ?? value,
  );
  const restriction = t("settings.permissions.grant.restriction", { values: LIST.format(values) });
  return `${grantBase(grant)} · ${restriction}`;
}

/** An other grant's row: its actions and scope, saying when a malformed or empty restriction is stored. */
export function otherGrantLabel(grant: ProfileGrant): string {
  const base = grantBase(grant);
  if (grant.onlyRecords === undefined || isWellFormedOnlyRecords(grant.onlyRecords)) return base;
  return `${base} · ${t("settings.permissions.grant.unknownRestriction")}`;
}

function grantBase(grant: ProfileGrant): string {
  const actions = grant.actions.map((action) => actionLabel(action)).join(", ");
  const scope = scopeLabel(grant.scope);
  return actions === "" ? scope : `${actions} · ${scope}`;
}

function restrictedValues(grant: ProfileGrant): readonly string[] {
  if (!isWellFormedOnlyRecords(grant.onlyRecords)) return [];
  const key = Object.keys(grant.onlyRecords)[0];
  return key === undefined ? [] : (grant.onlyRecords[key] ?? []);
}
