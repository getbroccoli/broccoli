import type { Viewer } from "@getbroccoli/web-sdk/people";

import type { Mode } from "@/__generated__/graphql";

/** What Settings' gate needs of a module's menu item: where it leads and the operation that opens it. */
export interface SettingsMenuItem {
  to?: string;
  operation?: string;
}

/** The operations that open a Settings page of their own, besides workspace settings and module options. */
const TERMS_OPERATION = "employees.MANAGE_TERMS";
const DOCUMENTS_OPERATION = "documents.MANAGE_CATEGORIES";
const LABELS_OPERATION = "MANAGE_LABELS";
const MODULES_OPERATION = "TURN_MODULES_ON_AND_OFF";
const PERMISSIONS_OPERATION = "MANAGE_PERMISSIONS";

/**
 * The Settings paths the person may open without `MANAGE_WORKSPACE`, in menu order: Terms, Documents,
 * Labels, the module settings they hold, the module options pages, Permissions and Modules. The rest
 * of the workspace stays closed.
 */
export function allowedSettingsPaths(
  me: Pick<Viewer, "operations">,
  parts: readonly SettingsMenuItem[],
  optionsPages: readonly string[],
  actingAs: boolean,
  mode: Mode,
): string[] {
  const holds = (operation: string) => me.operations.includes(operation);
  return [
    ...(holds(TERMS_OPERATION) ? ["/settings/terms"] : []),
    ...(holds(DOCUMENTS_OPERATION) && !actingAs ? ["/settings/documents"] : []),
    ...(holds(LABELS_OPERATION) ? ["/settings/labels"] : []),
    ...parts.flatMap(({ to, operation }) =>
      to !== undefined && operation !== undefined && holds(operation) ? [to] : [],
    ),
    ...optionsPages,
    ...(holds(PERMISSIONS_OPERATION) && !actingAs ? ["/settings/permissions"] : []),
    ...(holds(MODULES_OPERATION) && mode !== "SANDBOX" ? ["/settings/modules"] : []),
  ];
}
