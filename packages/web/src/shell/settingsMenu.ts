import type { MenuItem } from "@getbroccoli/web-sdk/module";

import type { Mode } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { activeIndexOf } from "./LeftNav/activeMenuPath";
import type { NavItem } from "./LeftNav/NavList";

/** The Settings menu: the company's own settings, the modules', then the person's own. */
export interface SettingsMenu {
  company: SettingsEntry[];
  modules: SettingsEntry[];
  personal: SettingsEntry[];
}

/** One line of the menu; its pages are tabs when there are several. */
export interface SettingsEntry {
  label: string;
  pages: NavItem[];
}

interface SettingsViewer {
  operations: readonly string[];
  isOwner?: boolean;
  /** Whom the person acts as, during which the server refuses some changes. */
  actingAs?: unknown;
}

/**
 * The Settings entries a person may open, for the menu, the tabs and the Settings route's gate.
 * Workspace settings also open a module's page that has no entry here.
 */
export function settingsMenuOf(
  viewer: SettingsViewer,
  mode: Mode,
  moduleParts: readonly MenuItem[],
  moduleOptions: readonly { id: string; label: string }[],
): SettingsMenu {
  return {
    company: companyEntriesOf(viewer, mode),
    modules: [
      ...moduleSettingsOf(viewer, moduleParts, moduleOptions),
      ...(mode === "SANDBOX" ? [] : moduleManagementOf(viewer)),
    ].map(entryOfPage),
    // A token acts as its owner, so nobody manages one while acting as someone else.
    personal: pageIf(!viewer.actingAs, "/settings/tokens", t("mcpAgents.tokens.title")).map(
      entryOfPage,
    ),
  };
}

/** The entry and the page of it that an address belongs to; undefined for a page the menu does not show. */
export function openSettingsEntry(
  { company, modules, personal }: SettingsMenu,
  pathname: string,
): { entry: SettingsEntry; page: NavItem } | undefined {
  const pages = [...company, ...modules, ...personal].flatMap((entry) =>
    entry.pages.map((page) => ({ entry, page })),
  );
  return pages[
    activeIndexOf(
      pages.map(({ page }) => page),
      pathname,
    )
  ];
}

/** The addresses of the menu's pages, in menu order. */
export function settingsPathsOf({ company, modules, personal }: SettingsMenu): string[] {
  return [...company, ...modules, ...personal].flatMap(({ pages }) =>
    pages.map(({ path, to }) => path ?? String(to)),
  );
}

function companyEntriesOf({ operations, actingAs }: SettingsViewer, mode: Mode): SettingsEntry[] {
  const holds = (operation: string) => operations.includes(operation);
  const managesWorkspace = holds("MANAGE_WORKSPACE");
  const managesTerms = managesWorkspace || holds("employees.MANAGE_TERMS");
  const managesDocuments = holds("documents.MANAGE_CATEGORIES") && !actingAs;
  const managesProcesses = managesWorkspace && !actingAs;
  const managesPermissions = holds("MANAGE_PERMISSIONS") && !actingAs;
  // A managed workspace looks distances up with Broccoli's key.
  const bringsGoogleKey = managesWorkspace && mode === "SELF_HOSTED";
  return [
    ...entryOf(t("settings.group.people"), [
      ...pageIf(managesTerms, "/settings/terms", t("terms.title")),
      ...pageIf(managesWorkspace, "/settings/locations", t("settings.locations.title")),
      ...pageIf(managesWorkspace, "/settings/departments", t("settings.departments.title")),
    ]),
    ...entryOf(t("settings.group.fieldsAndLabels"), [
      ...pageIf(managesWorkspace, "/settings/custom-fields", t("settings.customFields.title")),
      ...pageIf(holds("MANAGE_LABELS"), "/settings/labels", t("labels.title")),
    ]),
    ...pageIf(managesDocuments, "/settings/documents", t("settings.documents.title")).map(
      entryOfPage,
    ),
    ...pageIf(managesProcesses, "/settings/processes", t("settings.processes.title")).map(
      entryOfPage,
    ),
    ...entryOf(t("settings.group.workspace"), [
      ...pageIf(managesWorkspace, "/settings/workspace", t("settings.workspace.title")),
      ...pageIf(managesWorkspace, "/settings/ai", t("settings.ai.title")),
      ...pageIf(managesWorkspace, "/settings/email", t("settings.email.title")),
      ...pageIf(bringsGoogleKey, "/settings/google-maps", t("settings.googleMaps.title")),
    ]),
    ...pageIf(managesPermissions, "/settings/permissions", t("settings.permissions.nav")).map(
      entryOfPage,
    ),
  ];
}

/** Each module's own settings page and the page of the options it declares, A–Z. */
function moduleSettingsOf(
  { operations }: SettingsViewer,
  moduleParts: readonly MenuItem[],
  moduleOptions: readonly { id: string; label: string }[],
): NavItem[] {
  const held = moduleParts.filter(({ operation }) =>
    operations.includes(operation ?? "MANAGE_WORKSPACE"),
  );
  return [...held, ...moduleOptions.map(moduleOptionsPage)].sort((a, b) =>
    a.label.localeCompare(b.label),
  );
}

/** The pages that change which modules run; a sandbox has neither. */
function moduleManagementOf({ operations, isOwner = false }: SettingsViewer): NavItem[] {
  const usesStudio = isOwner && operations.includes("MANAGE_WORKSPACE");
  return [
    ...pageIf(
      operations.includes("TURN_MODULES_ON_AND_OFF"),
      "/settings/modules",
      t("settings.modules.title"),
    ),
    ...pageIf(usesStudio, "/settings/studio", t("studio.title")),
  ];
}

function pageIf(shown: boolean, to: NavItem["to"], label: string): NavItem[] {
  return shown ? [{ to, label }] : [];
}

/** A group of pages as one entry, named after its page when the person sees only one, or none. */
function entryOf(label: string, pages: NavItem[]): SettingsEntry[] {
  if (pages.length > 1) return [{ label, pages }];
  return pages.map(entryOfPage);
}

function entryOfPage(page: NavItem): SettingsEntry {
  return { label: page.label, pages: [page] };
}

/** The page of the options a module declares, which the app draws for it. */
function moduleOptionsPage({ id, label }: { id: string; label: string }): NavItem {
  return {
    id: `module-options-${id}`,
    to: "/settings/modules/$moduleId",
    params: { moduleId: id },
    path: `/settings/modules/${encodeURIComponent(id)}`,
    label,
  };
}
