import { type MessageKey, t } from "@/i18n";

import type { RecordAction, Scope } from "./profileGrid";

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

/** An action's words, or its raw stored name when it is not a known action. */
export function actionLabel(action: string): string {
  const label = (ACTION_LABELS as Readonly<Record<string, MessageKey | undefined>>)[action];
  return label === undefined ? action : t(label);
}

/** A scope's words, or its raw stored name when it is not a known scope. */
export function scopeLabel(scope: string): string {
  const label = (SCOPE_LABELS as Readonly<Record<string, MessageKey | undefined>>)[scope];
  return label === undefined ? scope : t(label);
}
