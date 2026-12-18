import { t } from "@/i18n";

import { moduleSectionLabel } from "./moduleSectionLabel";
import { objectLabel } from "./objectLabel";
import { operationLabel } from "./operationLabels";
import { SCOPE_LABELS } from "./profileCoverage";
import type { ProfileGrant, Scope, Ticks } from "./profileGrid";

/** One item of the editor's left list: an object or an operation, and what the draft makes of it. */
export type EditorItem = {
  kind: "object" | "operation";
  /** The object's id, or the operation's key. */
  key: string;
  label: string;
  /** What the item reaches, in the words beside its dot: "Everyone +2", "Allowed" or "No access". */
  summary: string;
  hasAccess: boolean;
};

/** A caption of the left list and its items, objects before operations; a null module is Workspace. */
export type EditorGroup = { module: string | null; label: string; items: EditorItem[] };

/** Which item the panel shows: its kind too, since an object and an operation may share a key. */
export type EditorSelection = Pick<EditorItem, "kind" | "key">;

/** An operation as the catalog sends it. */
type OperationEntry = { key: string; module: string | null; label: string | null };

/** What the left list sums up: the draft's ticks per object, the operations it allows and its extra grants. */
type Draft = {
  ticks: Record<string, Ticks>;
  operations: readonly string[];
  extraGrants?: readonly ProfileGrant[];
};

// eslint-disable-next-line broccoli-modules/module-id -- the left list groups the catalog's objects by module, and the catalog sends none.
const TIME_OFF_MODULE = "timeOff";

/** The module each core object belongs to; an object missing here goes to Workspace. */
const OBJECT_MODULES: Readonly<Record<string, string>> = {
  employee: "employees",
  terms: "employees",
  time_off: TIME_OFF_MODULE,
  working_pattern: TIME_OFF_MODULE,
  document: "documents",
};

/** The rows a summary names its widest from: Everyone, All reports, Direct reports, Everyone above them, Self. */
const WIDEST_FIRST: readonly Scope[] = ["all", "all_reports", "direct_reports", "managers", "self"];

/**
 * The editor's left list: the catalog's objects and operations grouped by module, each with what the
 * draft makes of it, and nothing without access when Hide no access is on.
 */
export function groupsOf(
  objects: readonly { object: string }[],
  operations: readonly OperationEntry[],
  draft: Draft,
  hideNoAccess: boolean,
): EditorGroup[] {
  const groups = new Map(
    groupsOfCatalog(objects, operations).map((group) => [group.module, group]),
  );
  const extraGrants = draft.extraGrants ?? [];
  for (const { object } of objects) {
    groups
      .get(objectModule(object))
      ?.items.push(objectItem(object, draft.ticks[object], extraGrants));
  }
  for (const entry of operations) {
    groups.get(entry.module)?.items.push(operationItem(entry, draft.operations));
  }
  return [...groups.values()]
    .map((group) => ({ ...group, items: shownItems(group.items, hideNoAccess) }))
    .filter((group) => group.items.length > 0);
}

/** The list's captions without items: Workspace first, then each module in the order its first object or operation appears. */
export function groupsOfCatalog(
  objects: readonly { object: string }[],
  operations: readonly OperationEntry[],
): EditorGroup[] {
  const modules = [
    null,
    ...objects.map(({ object }) => objectModule(object)),
    ...operations.map((entry) => entry.module),
  ];
  return [...new Set(modules)].map(groupOf);
}

/** Which group an object sits in: the module the core objects belong to, else Workspace. */
// shortcut: objects carry no module; read it from the catalog once modules declare objects.
export function objectModule(object: string): string | null {
  return OBJECT_MODULES[object] ?? null;
}

function groupOf(module: string | null): EditorGroup {
  const label =
    module === null ? t("settings.permissions.section.workspace") : moduleSectionLabel(module);
  return { module, label, items: [] };
}

/** An object's item: no ticks or extra grants read No access; otherwise its widest reached row and how many others are reached. */
function objectItem(
  object: string,
  ticks: Ticks = {},
  extraGrants: readonly ProfileGrant[] = [],
): EditorItem {
  const rows = WIDEST_FIRST.filter(
    (scope) =>
      (ticks[scope] ?? []).length > 0 ||
      extraGrants.some((grant) => grant.object === object && grant.scope === scope),
  );
  const widest = rows[0];
  return {
    kind: "object",
    key: object,
    label: objectLabel(object),
    summary: widest === undefined ? noAccess() : summaryOf(widest, rows.length - 1),
    hasAccess: widest !== undefined,
  };
}

function operationItem(entry: OperationEntry, allowed: readonly string[]): EditorItem {
  const isAllowed = allowed.includes(entry.key);
  return {
    kind: "operation",
    key: entry.key,
    label: operationLabel(entry),
    summary: isAllowed ? t("settings.permissions.item.allowed") : noAccess(),
    hasAccess: isAllowed,
  };
}

function summaryOf(scope: Scope, others: number): string {
  const label = t(SCOPE_LABELS[scope]);
  return others === 0
    ? label
    : t("settings.permissions.item.more", { scope: label, count: String(others) });
}

function noAccess(): string {
  return t("settings.permissions.item.noAccess");
}

function shownItems(items: readonly EditorItem[], hideNoAccess: boolean): EditorItem[] {
  return items.filter((item) => !hideNoAccess || item.hasAccess);
}
