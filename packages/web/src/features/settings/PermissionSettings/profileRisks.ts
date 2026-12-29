import { t } from "@/i18n";

import type { PermissionProfile } from "../cache";
import { type CatalogField, fieldLabel } from "./fieldsLabel";
import { fullObjectLabel } from "./objectLabel";
import { ACTION_LABELS, SCOPE_LABELS } from "./profileCoverage";
import type { ProfileGrant, RecordAction, Scope } from "./profileGrid";

/** The grants and operations a profile has: the loaded profile's, or the editor's draft. */
export type ProfileAccess = {
  grants: readonly ProfileGrant[];
  operations: readonly string[];
};

/** Something a save gives that the profile did not give before. */
export type ProfileRisk =
  | { kind: "MANAGE_PERMISSIONS" }
  | { kind: "ACT_AS"; object: string; scope: Scope }
  | { kind: "DELETE_PEOPLE"; scope: Scope }
  | {
      kind: "SENSITIVE_FIELD";
      object: string;
      field: string;
      action: "read" | "update";
      scope: Scope;
    };

/** One object and the fields the catalog offers it, to name a sensitive field in words. */
export type RiskObject = { object: string; fields: readonly CatalogField[] };

/** What a save gains that is risky, from the loaded profile's grants and operations and the draft's. */
export function profileRisks(loaded: ProfileAccess, draft: ProfileAccess): ProfileRisk[] {
  return [...operationRisks(loaded, draft), ...grantRisks(loaded.grants, draft.grants)];
}

/** Why deactivating takes away what people rely on; null when it is safe. */
export type DeactivationReason = "DEACTIVATES_ADMIN" | "DEACTIVATES_PROFILE_HELD_BY_PEOPLE";

/** Why deactivating takes away what people rely on: Admin, or a profile more than one person holds. */
export function deactivationRisk(
  profile: Pick<PermissionProfile, "key" | "active" | "peopleCount">,
): DeactivationReason | null {
  if (!profile.active) return null;
  if (profile.key === "ADMIN") return "DEACTIVATES_ADMIN";
  return profile.peopleCount > 1 ? "DEACTIVATES_PROFILE_HELD_BY_PEOPLE" : null;
}

/** The words of one risk line: what the save gives, and why it is risky when the line says. */
export type RiskLabel = { name: string; why: string | null };

/** The words of one risk line; only a line whose risk needs explaining carries a why. */
export function riskLabel(risk: ProfileRisk, objects: readonly RiskObject[]): RiskLabel {
  switch (risk.kind) {
    case "MANAGE_PERMISSIONS":
      return {
        name: t("settings.permissions.risk.managePermissions"),
        why: t("settings.permissions.risk.managePermissionsWhy"),
      };
    case "ACT_AS":
      return actAsLabel(risk);
    case "DELETE_PEOPLE":
      return { name: grantLine(PEOPLE, "delete", risk.scope), why: null };
    case "SENSITIVE_FIELD":
      return { name: sensitiveFieldLabel(risk, objects), why: null };
  }
}

/** Act as on Everyone reaches every person, so it says so; a narrower row keeps its grant line. */
function actAsLabel(risk: Extract<ProfileRisk, { kind: "ACT_AS" }>): RiskLabel {
  if (risk.scope !== "all")
    return { name: grantLine(risk.object, "act_as", risk.scope), why: null };
  return {
    name: t("settings.permissions.risk.actAsEveryone"),
    why: t("settings.permissions.risk.actAsWhy"),
  };
}

/** A sensitive field reads as its object, the field, the action and the row. */
function sensitiveFieldLabel(
  risk: Extract<ProfileRisk, { kind: "SENSITIVE_FIELD" }>,
  objects: readonly RiskObject[],
): string {
  return t("settings.permissions.risk.sensitiveField", {
    object: fullObjectLabel(risk.object),
    field: fieldWords(risk.object, risk.field, objects),
    action: t(ACTION_LABELS[risk.action]),
    scope: t(SCOPE_LABELS[risk.scope]),
  });
}

/** The words for a new act_as or delete grant. */
function grantLine(object: string, action: RecordAction, scope: Scope): string {
  return t("settings.permissions.risk.grant", {
    object: fullObjectLabel(object),
    action: t(ACTION_LABELS[action]),
    scope: t(SCOPE_LABELS[scope]),
  });
}

/** The object whose Delete grants are risky, since they remove people. */
const PEOPLE = "employee";

/** The operations whose gain is risky: they let the holder widen any profile. */
const MANAGE_PERMISSIONS = "MANAGE_PERMISSIONS";

/** The scopes Act as is risky at: Direct reports and Self stay within what a manager already sees. */
const ACT_AS_BEYOND_DIRECT_REPORTS: readonly Scope[] = ["all_reports", "managers", "all"];

/** The actions that read or write a sensitive field. */
const SENSITIVE_ACTIONS: readonly ("read" | "update")[] = ["read", "update"];

/** A new Manage permissions operation is risky; keeping or losing it is not. */
function operationRisks(loaded: ProfileAccess, draft: ProfileAccess): ProfileRisk[] {
  if (!draft.operations.includes(MANAGE_PERMISSIONS)) return [];
  return loaded.operations.includes(MANAGE_PERMISSIONS) ? [] : [{ kind: "MANAGE_PERMISSIONS" }];
}

/** What every draft grant gains, one line per gain. */
function grantRisks(
  loaded: readonly ProfileGrant[],
  draft: readonly ProfileGrant[],
): ProfileRisk[] {
  const risks: ProfileRisk[] = [];
  const seen = new Set<string>();
  for (const grant of draft) {
    for (const risk of grantRisksOf(loaded, grant)) {
      const key = JSON.stringify(risk);
      if (seen.has(key)) continue;
      seen.add(key);
      risks.push(risk);
    }
  }
  return risks;
}

/** What one draft grant gains: a wider Act as, Delete on people, or a sensitive field. */
function grantRisksOf(loaded: readonly ProfileGrant[], grant: ProfileGrant): ProfileRisk[] {
  return [
    ...actAsRisks(loaded, grant),
    ...deletePeopleRisks(loaded, grant),
    ...sensitiveFieldRisks(loaded, grant),
  ];
}

/** Act as at All reports or wider, unless a loaded grant already reaches that row. */
function actAsRisks(loaded: readonly ProfileGrant[], grant: ProfileGrant): ProfileRisk[] {
  const { scope } = grant;
  if (!grant.actions.includes("act_as") || !ACT_AS_BEYOND_DIRECT_REPORTS.includes(scope)) return [];
  const reached = loaded.some(
    (one) =>
      one.object === grant.object && one.actions.includes("act_as") && reaches(one.scope, scope),
  );
  return reached ? [] : [{ kind: "ACT_AS", object: grant.object, scope }];
}

/** Delete on people, unless a loaded grant already deletes that row. */
function deletePeopleRisks(loaded: readonly ProfileGrant[], grant: ProfileGrant): ProfileRisk[] {
  if (grant.object !== PEOPLE || !grant.actions.includes("delete")) return [];
  const reached = loaded.some(
    (one) =>
      one.object === PEOPLE && one.actions.includes("delete") && reaches(one.scope, grant.scope),
  );
  return reached ? [] : [{ kind: "DELETE_PEOPLE", scope: grant.scope }];
}

/** Each sensitive field the grant names for View or Edit, unless a loaded grant already names it there. */
function sensitiveFieldRisks(loaded: readonly ProfileGrant[], grant: ProfileGrant): ProfileRisk[] {
  return SENSITIVE_ACTIONS.flatMap((action) => {
    if (!grant.actions.includes(action)) return [];
    return (grant.sensitiveFields ?? [])
      .filter((field) => !namesField(loaded, grant.object, field, action, grant.scope))
      .map((field) => ({
        kind: "SENSITIVE_FIELD" as const,
        object: grant.object,
        field,
        action,
        scope: grant.scope,
      }));
  });
}

/** Whether a loaded grant names the field for that action at a row reaching the draft's. */
function namesField(
  loaded: readonly ProfileGrant[],
  object: string,
  field: string,
  action: "read" | "update",
  scope: Scope,
): boolean {
  return loaded.some(
    (one) =>
      one.object === object &&
      one.actions.includes(action) &&
      (one.sensitiveFields ?? []).includes(field) &&
      reaches(one.scope, scope),
  );
}

/** Whether a grant at `held` reaches the row `draft`: Everyone covers every row, All reports also Direct reports. */
function reaches(held: Scope, draft: Scope): boolean {
  return held === "all" || (held === "all_reports" && draft === "direct_reports") || held === draft;
}

/** What the catalog calls the field; a field it no longer offers keeps its name. */
function fieldWords(object: string, field: string, objects: readonly RiskObject[]): string {
  const entry = objects
    .find((one) => one.object === object)
    ?.fields.find((one) => one.name === field);
  return entry ? fieldLabel(entry) : field;
}
