import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { type MessageKey, t } from "@/i18n";

type OperationEntry = PermissionSettingsQuery["permissionProfiles"]["operations"][number];

/** The words for a core operation, which the server leaves unlabelled; a module operation brings its own. */
const LABELS: Partial<Record<string, MessageKey>> = {
  MANAGE_WORKSPACE: "settings.permissions.operationLabel.manageWorkspace",
  MANAGE_PERMISSIONS: "settings.permissions.operationLabel.managePermissions",
  MANAGE_MODULE_OPTIONS: "settings.permissions.operationLabel.moduleOptions",
  "employees.MANAGE_TERMS": "settings.permissions.operationLabel.terms",
  RESET_WORKSPACE: "settings.permissions.operationLabel.resetWorkspace",
  DEVELOP_MODULES: "settings.permissions.operationLabel.developModules",
};

/** What each core operation allows, as its Allowed row says it. */
const DESCRIPTIONS: Partial<Record<string, MessageKey>> = {
  MANAGE_WORKSPACE: "settings.permissions.operationDescription.manageWorkspace",
  MANAGE_PERMISSIONS: "settings.permissions.operationDescription.managePermissions",
  MANAGE_MODULE_OPTIONS: "settings.permissions.operationDescription.moduleOptions",
  "employees.MANAGE_TERMS": "settings.permissions.operationDescription.terms",
};

/** What an Allowed row calls the operation: the module's own label, else the words for a core one. */
export function operationLabel({ key, label }: OperationEntry): string {
  if (label !== null) return label;
  const words = LABELS[key];
  return words ? t(words) : key;
}

/** What an Allowed row says the operation allows: the module's own description, else the words for a core one. */
export function operationDescription({ key, description }: OperationEntry): string {
  if (description !== null) return description;
  const words = DESCRIPTIONS[key];
  return words ? t(words) : "";
}
