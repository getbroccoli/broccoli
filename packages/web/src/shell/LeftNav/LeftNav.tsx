import { useQuery } from "@apollo/client/react";
import {
  AppWindow,
  CalendarStar,
  CaretLeft,
  CheckSquare,
  FileText,
  House,
  PaperPlaneTilt,
  Robot,
  Users,
} from "@phosphor-icons/react";
import { Link, useRouterState } from "@tanstack/react-router";
import type { MenuItem } from "@getbroccoli/web-sdk/module";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { cn } from "@getbroccoli/web-sdk/ui";

import {
  AppMenuDocument,
  LeftNavAgentConnectionDocument,
  ManualProcessesDocument,
  RequestsDocument,
} from "@/__generated__/graphql";

import { useTasksNeedingYou } from "@/features/tasks";
import { t } from "@/i18n";

import { visibleInSection } from "../appMenuSections";
import { appMenuItems } from "../moduleMenus";
import { ProfileMenu } from "../ProfileMenu";
import { openSettingsEntry, type SettingsEntry } from "../settingsMenu";
import { useInSettings } from "../useInSettings";
import { useSettingsMenu } from "../useSettingsMenu";
import { WorkspaceMenu } from "../WorkspaceMenu";
import { activeIndexOf } from "./activeMenuPath";
import { menuIconOf } from "./menuIconOf";
import { NavList, type NavItem } from "./NavList";

/**
 * The app menu, or the Settings menu while a settings page is open. On wide screens both
 * sit side by side in one strip that slides between them.
 */
export function LeftNav() {
  const me = useViewer();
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
    { to: "/holidays", label: t("nav.holidays"), icon: CalendarStar },
    ...useRequestsItem(),
    ...moduleMain.map(moduleNavItem),
    ...useManualProcessItems(),
    ...appPageItems,
    {
      to: "/agent",
      label: t("nav.yourAgent"),
      icon: Robot,
      dotLabel: agentConnected ? t("mcpAgents.connected.badge") : undefined,
    },
  ];
  const activeIndex = activeIndexOf([...appItems, ...managementItems], pathname);
  const settingsMenu = useSettingsMenu();
  const openEntry = openSettingsEntry(settingsMenu, pathname)?.entry;
  // An entry opens its first page and stays highlighted on all of them.
  const settingsList = (entries: SettingsEntry[]) => ({
    items: entries.flatMap(({ label, pages: [first] }) => (first ? [{ ...first, label }] : [])),
    activeIndex: entries.findIndex((entry) => entry === openEntry),
  });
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
          <div className="max-md:max-w-36 max-md:shrink-0 md:pt-1 md:pb-4">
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
          {settingsMenu.company.length > 0 && (
            <NavList label={t("settings.title")} {...settingsList(settingsMenu.company)} />
          )}
          {settingsMenu.modules.length > 0 && (
            <>
              <span className={cn(groupLabelClass, settingsMenu.company.length > 0 && "md:pt-4")}>
                {t("settings.group.modules")}
              </span>
              <NavList
                label={t("settings.group.modules")}
                {...settingsList(settingsMenu.modules)}
              />
            </>
          )}
          {settingsMenu.personal.length > 0 && (
            <>
              <span
                className={cn(
                  groupLabelClass,
                  settingsMenu.company.length + settingsMenu.modules.length > 0 && "md:pt-4",
                )}
              >
                {t("settings.group.personal")}
              </span>
              <NavList
                label={t("settings.group.personal")}
                {...settingsList(settingsMenu.personal)}
              />
            </>
          )}
          <ProfileMenu />
        </div>
      </div>
    </aside>
  );
}

const menuClass =
  "relative flex items-center gap-3 px-3 py-2 max-md:overflow-x-auto md:h-full md:w-56 md:flex-col md:items-stretch md:gap-1 md:py-4";

const groupLabelClass =
  "px-2 pb-1 text-[10.5px] font-medium tracking-wide text-foreground/70 uppercase max-md:hidden";

/** A module menu item as a nav link, without the fields that say who sees it. */
function moduleNavItem(item: MenuItem): NavItem {
  return { to: item.to, label: item.label, icon: item.icon ?? AppWindow };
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

/** The Requests page, once there is a form the person may send. */
function useRequestsItem(): NavItem[] {
  const forms = useQuery(RequestsDocument, { fetchPolicy: "cache-first" }).data?.processStartForms;
  return forms?.length
    ? [{ to: "/requests", label: t("requests.title"), icon: PaperPlaneTilt }]
    : [];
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
