import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { type MessageKey, t } from "@/i18n";

import { moduleSectionLabel } from "./moduleSectionLabel";

type OperationEntry = PermissionSettingsQuery["permissionProfiles"]["operations"][number];

/** The words for a core operation, which the server leaves unlabelled; a module operation brings its own. */
const LABELS: Partial<Record<string, MessageKey>> = {
  MANAGE_WORKSPACE: "settings.permissions.operationLabel.manageWorkspace",
  MANAGE_PERMISSIONS: "settings.permissions.operationLabel.managePermissions",
  MANAGE_MODULE_OPTIONS: "settings.permissions.operationLabel.moduleOptions",
  MANAGE_LABELS: "settings.permissions.operationLabel.labels",
  APPROVE_FOR_OTHERS: "settings.permissions.operationLabel.approveForOthers",
  TURN_MODULES_ON_AND_OFF: "settings.permissions.operationLabel.turnModulesOnAndOff",
  "employees.MANAGE_TERMS": "settings.permissions.operationLabel.terms",
  "documents.MANAGE_CATEGORIES": "settings.permissions.operationLabel.documentCategories",
  RESET_WORKSPACE: "settings.permissions.operationLabel.resetWorkspace",
  DEVELOP_MODULES: "settings.permissions.operationLabel.developModules",
};

/** What each core operation allows, as its Allowed row says it. */
const DESCRIPTIONS: Partial<Record<string, MessageKey>> = {
  MANAGE_WORKSPACE: "settings.permissions.operationDescription.manageWorkspace",
  MANAGE_PERMISSIONS: "settings.permissions.operationDescription.managePermissions",
  MANAGE_MODULE_OPTIONS: "settings.permissions.operationDescription.moduleOptions",
  MANAGE_LABELS: "settings.permissions.operationDescription.labels",
  APPROVE_FOR_OTHERS: "settings.permissions.operationDescription.approveForOthers",
  TURN_MODULES_ON_AND_OFF: "settings.permissions.operationDescription.turnModulesOnAndOff",
  "employees.MANAGE_TERMS": "settings.permissions.operationDescription.terms",
  "documents.MANAGE_CATEGORIES": "settings.permissions.operationDescription.documentCategories",
};

/** The words an operation needs to name it: its key, and the module's label when it has one. */
type Labelled = Pick<OperationEntry, "key" | "label">;

/** What an Allowed row calls the operation: the module's own label, else the words for a core one. */
export function operationLabel({ key, label }: Labelled): string {
  if (label !== null) return label;
  const words = LABELS[key];
  return words ? t(words) : key;
}

/** The name for an operation: its catalog label, else the words for a core one, else its key. */
export function operationNameOf(
  key: string,
  catalog: readonly Pick<OperationEntry, "key" | "label">[],
): string {
  const entry = catalog.find((one) => one.key === key);
  return operationLabel(entry ?? { key, label: null });
}

/** What naming an operation's declarer takes: its key, and its module when it has one. */
type Described = Pick<OperationEntry, "key" | "module">;

/** What an Allowed row says the operation allows: the module's own description, else the words for a core one. */
export function operationDescription({ key, description }: OperationEntry): string {
  if (description !== null) return description;
  const words = DESCRIPTIONS[key];
  return words ? t(words) : "";
}

/** Who declares a module's operation, to follow its description; a core operation names nobody. */
export function operationDeclaredBy({ key, module }: Described): string | null {
  if (module === null) return null;
  return t("settings.permissions.declaredBy", { module: moduleSectionLabel(module), key });
}
