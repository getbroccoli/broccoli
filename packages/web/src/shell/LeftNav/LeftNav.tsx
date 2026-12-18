import { useQuery } from "@apollo/client/react";
import {
  AppWindow,
  CaretLeft,
  CheckSquare,
  FileText,
  House,
  Robot,
  Users,
} from "@phosphor-icons/react";
import { Link, useRouteContext, useRouterState } from "@tanstack/react-router";
import type { MenuItem } from "@getbroccoli/web-sdk/module";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { cn } from "@getbroccoli/web-sdk/ui";

import {
  AppMenuDocument,
  LeftNavAgentConnectionDocument,
  ManualProcessesDocument,
  ModuleOptionsSettingsDocument,
} from "@/__generated__/graphql";

import { useTasksNeedingYou } from "@/features/tasks";
import { t } from "@/i18n";

import { visibleInSection } from "../appMenuSections";
import { appMenuItems, settingsMenuItems } from "../moduleMenus";
import { ProfileMenu } from "../ProfileMenu";
import { useInSettings } from "../useInSettings";
import { WorkspaceMenu } from "../WorkspaceMenu";
import { activeIndexOf } from "./activeMenuPath";
import { menuIconOf } from "./menuIconOf";
import { NavList, type NavItem } from "./NavList";

import {
  AI_ITEM,
  CUSTOM_FIELDS_ITEM,
  DEPARTMENTS_ITEM,
  DOCUMENTS_ITEM,
  EMAIL_ITEM,
  LABELS_ITEM,
  LOCATIONS_ITEM,
  MODULES_ITEM,
  PERMISSIONS_ITEM,
  STUDIO_ITEM,
  TERMS_ITEM,
  WORKSPACE_ITEM,
} from "./settingsItems";

/**
 * The app menu, or the Settings menu while a settings page is open. On wide screens both
 * sit side by side in one strip that slides between them.
 */
export function LeftNav() {
  const me = useViewer();
  const { me: session, mode } = useRouteContext({ from: "__root__" });
  const inSettings = useInSettings();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const tasksNeedingYou = useTasksNeedingYou() ?? 0;
  const agentConnected = Boolean(
    useQuery(LeftNavAgentConnectionDocument, { fetchPolicy: "cache-first" }).data
      ?.myAgentConnection,
  );
  const { main: appPageItems, management } = useAppPageItems();
  const profiles = me.permissionProfiles ?? [];
  const moduleItems = appMenuItems
    .useParts()
    .flat()
    .filter((item) => visibleInSection(item, profiles));
  const moduleMain = moduleItems.filter((item) => (item.section ?? "MAIN") === "MAIN");
  const managementItems = [
    ...moduleItems.filter((item) => item.section === "MANAGEMENT").map(moduleNavItem),
    ...management,
  ];
  const appItems: NavItem[] = [
    { to: "/", label: t("nav.today"), icon: House },
    {
      to: "/tasks",
      label: t("nav.tasks"),
      icon: CheckSquare,
      count: tasksNeedingYou,
      countLabel: t("nav.tasksNeedYou", { count: String(tasksNeedingYou) }),
    },
    { to: "/people", label: t("nav.people"), icon: Users },
    { to: "/documents", label: t("nav.documents"), icon: FileText },
    ...moduleMain.map(moduleNavItem),
    ...useManualProcessItems(),
    ...appPageItems,
    {
      to: "/agent",
      label: t("nav.yourAgent"),
      icon: Robot,
      dotLabel: agentConnected ? t("nav.agentConnected") : undefined,
    },
  ];
  const activeIndex = activeIndexOf([...appItems, ...managementItems], pathname);
  const moduleOptionsItems = useModuleOptionsItems(inSettings);
  const managesWorkspace = me.operations.includes("MANAGE_WORKSPACE");
  // Workspace settings open every part; without them, only the parts whose operation the person holds.
  const heldSettingsParts = settingsMenuItems
    .useParts()
    .flat()
    .filter(({ operation }) =>
      operation === undefined ? managesWorkspace : me.operations.includes(operation),
    );
  const areaItems = [
    ...(managesWorkspace || me.operations.includes("employees.MANAGE_TERMS") ? [TERMS_ITEM] : []),
    ...heldSettingsParts,
    ...moduleOptionsItems,
    ...(managesWorkspace ? [CUSTOM_FIELDS_ITEM, LOCATIONS_ITEM, DEPARTMENTS_ITEM] : []),
    ...(me.operations.includes("documents.MANAGE_CATEGORIES") && !session?.actingAs
      ? [DOCUMENTS_ITEM]
      : []),
    ...(me.operations.includes("MANAGE_LABELS") ? [LABELS_ITEM] : []),
    ...(me.operations.includes("MANAGE_PERMISSIONS") && !session?.actingAs
      ? [PERMISSIONS_ITEM]
      : []),
  ];
  const systemItems = [
    ...(managesWorkspace ? [AI_ITEM, EMAIL_ITEM] : []),
    ...(me.operations.includes("TURN_MODULES_ON_AND_OFF") && mode !== "SANDBOX"
      ? [MODULES_ITEM]
      : []),
    ...(managesWorkspace && session?.isOwner && mode !== "SANDBOX" ? [STUDIO_ITEM] : []),
    ...(managesWorkspace ? [WORKSPACE_ITEM] : []),
  ];
  return (
    <aside className="shrink-0 md:h-full md:w-56 md:overflow-hidden">
      <div
        className={cn(
          "md:flex md:h-full md:w-112 md:ease-[cubic-bezier(0.65,0,0.35,1)] md:motion-safe:transition-transform md:motion-safe:duration-500",
          inSettings && "md:-translate-x-1/2",
        )}
      >
        {/* `inert` keeps Tab and screen readers out of the menu slid off screen. */}
        <div inert={inSettings} className={cn(menuClass, inSettings && "max-md:hidden")}>
          <div className="min-w-0 flex-1 md:flex-none md:pt-1 md:pb-4">
            <WorkspaceMenu />
          </div>
          <NavList label={t("nav.label")} items={appItems} activeIndex={activeIndex} />
          {managementItems.length > 0 && (
            <>
              <span className={cn(groupLabelClass, "md:pt-4")}>{t("nav.management")}</span>
              <NavList
                label={t("nav.management")}
                items={managementItems}
                activeIndex={activeIndex - appItems.length}
              />
            </>
          )}
          <ProfileMenu />
        </div>
        <div inert={!inSettings} className={cn(menuClass, !inSettings && "max-md:hidden")}>
          <Link
            to="/"
            className="flex h-8 items-center gap-2 rounded-md px-2 text-sm font-medium whitespace-nowrap text-foreground/80 transition-colors hover:bg-foreground/5"
          >
            <CaretLeft size={14} weight="bold" />
            {t("nav.backToApp")}
          </Link>
          <span className="px-2 pt-3 pb-4 text-lg font-bold tracking-tight max-md:hidden">
            {t("settings.title")}
          </span>
          <span className={groupLabelClass}>{t("settings.areas")}</span>
          <NavList label={t("settings.areas")} items={areaItems} />
          {systemItems.length > 0 && (
            <>
              <span className={cn(groupLabelClass, "md:pt-4")}>{t("settings.system")}</span>
              <NavList label={t("settings.system")} items={systemItems} />
            </>
          )}
          <ProfileMenu />
        </div>
      </div>
    </aside>
  );
}

const menuClass =
  "flex items-center gap-3 px-3 py-2 max-md:overflow-x-auto md:h-full md:w-56 md:flex-col md:items-stretch md:gap-1 md:py-4";

const groupLabelClass =
  "px-2 pb-1 text-[10.5px] font-medium tracking-wide text-foreground/40 uppercase max-md:hidden";

/** A module menu item as a nav link, without the fields that say who sees it. */
function moduleNavItem(item: MenuItem): NavItem {
  return { to: item.to, label: item.label, icon: item.icon ?? AppWindow };
}

/** One Settings entry per module whose settings the person may change, read once Settings opens. */
function useModuleOptionsItems(inSettings: boolean): NavItem[] {
  const modules = useQuery(ModuleOptionsSettingsDocument, {
    fetchPolicy: "cache-first",
    skip: !inSettings,
  }).data?.moduleOptions;
  return (modules ?? []).map(({ id, label }) => ({
    id: `module-options-${id}`,
    to: "/settings/modules/$moduleId",
    params: { moduleId: id },
    label,
  }));
}

/** One entry per app page with a menu entry, of the modules that run, in menu order. */
function useAppPageItems(): { main: NavItem[]; management: NavItem[] } {
  const entries = useQuery(AppMenuDocument, { fetchPolicy: "cache-first" }).data?.appMenu ?? [];
  const main: NavItem[] = [];
  const management: NavItem[] = [];
  for (const { id, path, label, icon, section } of entries) {
    const item: NavItem = {
      id,
      to: "/$",
      params: { _splat: path.slice(1) },
      path,
      label,
      icon: menuIconOf(icon),
    };
    (section === "MANAGEMENT" ? management : main).push(item);
  }
  return { main, management };
}

/** The menu entries of the manual processes the build's modules declare, by position. */
function useManualProcessItems(): NavItem[] {
  const processes = useQuery(ManualProcessesDocument, { fetchPolicy: "cache-first" }).data
    ?.manualProcesses;
  return (processes ?? []).flatMap(({ id, moduleId, key, menu }) =>
    menu
      ? [
          {
            id,
            to: "/apps/$moduleId/$processKey/{-$recordId}",
            params: { moduleId, processKey: key },
            path: `/apps/${moduleId}/${key}`,
            label: menu.label,
            icon: menuIconOf(menu.icon),
          },
        ]
      : [],
  );
}
