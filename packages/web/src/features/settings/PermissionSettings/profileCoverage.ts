import { type MessageKey, t } from "@/i18n";

import type { PermissionProfile } from "../cache";
import { objectLabel } from "./objectLabel";
import { ACTIONS, type RecordAction, SCOPES, type Scope } from "./profileGrid";

type ObjectEntry = { object: string; actions: readonly string[] };

type CoverageGrant = {
  object: string;
  actions: readonly RecordAction[];
  scope: Scope;
};

const ACTION_LABELS: Record<RecordAction, MessageKey> = {
  read: "settings.permissions.column.view",
  create: "settings.permissions.column.add",
  update: "settings.permissions.column.edit",
  delete: "settings.permissions.column.delete",
  act_as: "settings.permissions.column.actAs",
};

const SCOPE_LABELS: Record<Scope, MessageKey> = {
  self: "settings.permissions.row.self",
  all: "settings.permissions.row.everyone",
  direct_reports: "settings.permissions.row.directReports",
  all_reports: "settings.permissions.row.allReports",
  managers: "settings.permissions.row.managers",
};

const OPERATION_LABELS: Partial<Record<string, MessageKey>> = {
  MANAGE_WORKSPACE: "settings.permissions.operation.manageWorkspace",
  MANAGE_PERMISSIONS: "settings.permissions.operation.managePermissions",
  RESET_WORKSPACE: "settings.permissions.operation.resetWorkspace",
  DEVELOP_MODULES: "settings.permissions.operation.developModules",
};

const LIST = new Intl.ListFormat("en-GB", { type: "unit", style: "short" });

/** What a profile covers in one line: its actions and who they reach per object, then its operations. */
export function profileCoverage(
  profile: Pick<PermissionProfile, "grants" | "operations">,
  objects: readonly ObjectEntry[],
): string {
  const grants = effectiveGrants(profile.grants, objects);
  const parts = objects.flatMap(({ object }) => {
    const coverage = objectCoverage(
      object,
      grants.filter((grant) => grant.object === object),
    );
    return coverage ? [coverage] : [];
  });
  const operations = operationsCoverage(profile.operations);
  if (operations) parts.push(operations);
  return parts.length > 0 ? parts.join(" · ") : t("settings.permissions.coverage.empty");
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

function objectCoverage(object: string, grants: readonly CoverageGrant[]): string | null {
  if (grants.length === 0) return null;
  const scopes = SCOPES.filter((scope) => grants.some((grant) => grant.scope === scope));
  const reached = scopes.map((scope) =>
    t("settings.permissions.coverage.grant", {
      actions: LIST.format(
        ACTIONS.filter((action) =>
          grants.some((grant) => grant.scope === scope && grant.actions.includes(action)),
        ).map((action) => t(ACTION_LABELS[action])),
      ),
      scope: t(SCOPE_LABELS[scope]),
    }),
  );
  return t("settings.permissions.coverage.object", {
    object: objectLabel(object),
    grants: reached.join("; "),
  });
}

function operationsCoverage(operations: readonly string[]): string | null {
  if (operations.length === 0) return null;
  return t("settings.permissions.coverage.operations", {
    operations: LIST.format(operations.map(operationLabel)),
  });
}

function operationLabel(operation: string): string {
  const label = OPERATION_LABELS[operation];
  if (label) return t(label);
  const words = (operation.split(".").at(-1) ?? operation).replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function isScope(value: string): value is Scope {
  return SCOPES.includes(value as Scope);
}
