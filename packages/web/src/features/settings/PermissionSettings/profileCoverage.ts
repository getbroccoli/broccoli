import { type MessageKey, t } from "@/i18n";

import type { PermissionProfile } from "../cache";
import { groupsOfCatalog, objectModule } from "./editorItems";
import { operationNameOf } from "./operationLabels";
import { ACTIONS, type RecordAction, SCOPES, type Scope } from "./profileGrid";

type ObjectEntry = { object: string; actions: readonly string[] };

/** One operation the editor offers, as the server describes it. */
type OperationEntry = { key: string; module: string | null; label: string | null };

/** What a profile covers needs its kind, its own grants and the built-in ones it may have switched off. */
type CoveredProfile = Pick<PermissionProfile, "key" | "grants" | "codeGrants" | "operations">;

type CoverageGrant = {
  object: string;
  actions: readonly RecordAction[];
  scope: Scope;
};

/** What the grid's columns call each action. */
export const ACTION_LABELS: Record<RecordAction, MessageKey> = {
  read: "settings.permissions.column.view",
  create: "settings.permissions.column.add",
  update: "settings.permissions.column.edit",
  delete: "settings.permissions.column.delete",
  act_as: "settings.permissions.column.actAs",
};

/** What the grid's rows call each scope. */
export const SCOPE_LABELS: Record<Scope, MessageKey> = {
  self: "settings.permissions.row.self",
  all: "settings.permissions.row.everyone",
  direct_reports: "settings.permissions.row.directReports",
  all_reports: "settings.permissions.row.allReports",
  managers: "settings.permissions.row.managers",
};

export const LIST = new Intl.ListFormat("en-GB", { type: "unit", style: "short" });

/** What a profile covers in one line: the groups it reaches, its operations, and the built-in grants it lost. */
export function profileCoverage(
  profile: CoveredProfile,
  objects: readonly ObjectEntry[],
  operations: readonly OperationEntry[] = [],
): string {
  const parts = coverageParts(profile, objects, operations);
  return parts.length > 0 ? parts.join(" · ") : t("settings.permissions.coverage.empty");
}

function coverageParts(
  profile: CoveredProfile,
  objects: readonly ObjectEntry[],
  operations: readonly OperationEntry[],
): string[] {
  const everything = everythingCoverage(profile.key);
  if (everything) return [everything];
  const grants = effectiveGrants(profile.grants, objects);
  return [
    groupsCoverage(grants, objects, operations),
    operationsCoverage(profile.operations, operations),
    switchedOffCoverage(profile),
  ].filter((part): part is string => part !== null);
}

/** What Owner and Admin cover needs no grant: they reach everything. */
function everythingCoverage(key: string): string | null {
  if (key === "OWNER") return t("settings.permissions.coverage.owner");
  if (key === "ADMIN") return t("settings.permissions.coverage.admin");
  return null;
}

/** The grants whose object and actions the editor still offers, so turned-off modules leave the line. */
function effectiveGrants(
  grants: PermissionProfile["grants"],
  objects: readonly ObjectEntry[],
): CoverageGrant[] {
  const catalog = new Map(objects.map(({ object, actions }) => [object, actions]));
  return grants.flatMap(({ object, actions, scope }) => {
    const offered = catalog.get(object);
    const held = actions.filter(
      (action): action is RecordAction =>
        offered?.includes(action) === true && ACTIONS.includes(action as RecordAction),
    );
    return held.length > 0 && isScope(scope) ? [{ object, actions: held, scope }] : [];
  });
}

/** The left list's captions the profile reaches, in its order. */
function groupsCoverage(
  grants: readonly CoverageGrant[],
  objects: readonly ObjectEntry[],
  operations: readonly OperationEntry[],
): string | null {
  const labels = groupsOfCatalog(objects, operations)
    .filter(({ module }) => grants.some((grant) => objectModule(grant.object) === module))
    .map(({ label }) => label);
  return labels.length > 0 ? LIST.format(labels) : null;
}

function operationsCoverage(
  held: readonly string[],
  operations: readonly OperationEntry[],
): string | null {
  if (held.length === 0) return null;
  return LIST.format(held.map((key) => operationNameOf(key, operations)));
}

/** How many built-in grants a built-in profile has switched off, compared by key. */
function switchedOffCoverage(profile: CoveredProfile): string | null {
  const held = new Set(profile.grants.map(({ key }) => key));
  const count = profile.codeGrants.filter(({ key }) => !held.has(key)).length;
  if (count === 0) return null;
  if (count === 1) return t("settings.permissions.coverage.switchedOffOne");
  return t("settings.permissions.coverage.switchedOff", { count: String(count) });
}

function isScope(value: string): value is Scope {
  return SCOPES.includes(value as Scope);
}
