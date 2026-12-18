import { t } from "@/i18n";

import type { NavItem } from "./NavList";

export const TERMS_ITEM: NavItem = { to: "/settings/terms", label: t("terms.title") };
export const CUSTOM_FIELDS_ITEM: NavItem = {
  to: "/settings/custom-fields",
  label: t("settings.customFields.title"),
};
export const LOCATIONS_ITEM: NavItem = {
  to: "/settings/locations",
  label: t("settings.locations.title"),
};
export const DEPARTMENTS_ITEM: NavItem = {
  to: "/settings/departments",
  label: t("settings.departments.title"),
};
/** For holders of the operation, never while acting: the server refuses changes then. */
export const DOCUMENTS_ITEM: NavItem = {
  to: "/settings/documents",
  label: t("settings.documents.title"),
};
export const LABELS_ITEM: NavItem = { to: "/settings/labels", label: t("labels.title") };
/** For holders of the operation: the optional modules they turn off and on. */
export const MODULES_ITEM: NavItem = {
  to: "/settings/modules",
  label: t("settings.modules.title"),
};

/** For admins, who alone change permission profiles and give them. */
export const PERMISSIONS_ITEM: NavItem = {
  to: "/settings/permissions",
  label: t("settings.permissions.nav"),
};
export const AI_ITEM: NavItem = { to: "/settings/ai", label: t("settings.ai.title") };
export const EMAIL_ITEM: NavItem = { to: "/settings/email", label: t("settings.email.title") };
/** For the owner, who alone tries their agent's preview and publishes it; never in a sandbox. */
export const STUDIO_ITEM: NavItem = { to: "/settings/studio", label: t("studio.title") };
/** For the owner outside the demo, whose owner exits the demo instead. */
export const WORKSPACE_ITEM: NavItem = {
  to: "/settings/workspace",
  label: t("settings.workspace.title"),
};

/** Every built-in Settings page, whether or not the viewer may open it; item pages name their section from these. */
export const BUILT_IN_SETTINGS_ITEMS: NavItem[] = [
  TERMS_ITEM,
  CUSTOM_FIELDS_ITEM,
  LOCATIONS_ITEM,
  DEPARTMENTS_ITEM,
  DOCUMENTS_ITEM,
  LABELS_ITEM,
  MODULES_ITEM,
  PERMISSIONS_ITEM,
  AI_ITEM,
  EMAIL_ITEM,
  STUDIO_ITEM,
  WORKSPACE_ITEM,
];
