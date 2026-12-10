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
import { Link, useRouteContext } from "@tanstack/react-router";
import { type ReactNode } from "react";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { cn } from "@getbroccoli/web-sdk/ui";

import {
  AppMenuDocument,
  LeftNavAgentConnectionDocument,
  ManualProcessesDocument,
  ModuleOptionsSettingsDocument,
} from "@/__generated__/graphql";

import { useDemoPresent } from "@/features/demo";
import { useTasksNeedingYou } from "@/features/tasks";
import { t } from "@/i18n";

import { appMenuItems, settingsMenuItems } from "../moduleMenus";
import { ProfileMenu } from "../ProfileMenu";
import { useInSettings } from "../useInSettings";
import { WorkspaceMenu } from "../WorkspaceMenu";
import { NavList, type NavItem } from "./NavList";

const TERMS_ITEM: NavItem = { to: "/settings/terms", label: t("terms.title") };
const CUSTOM_FIELDS_ITEM: NavItem = {
  to: "/settings/custom-fields",
  label: t("settings.customFields.title"),
};
const LOCATIONS_ITEM: NavItem = { to: "/settings/locations", label: t("settings.locations.title") };
const DEPARTMENTS_ITEM: NavItem = {
  to: "/settings/departments",
  label: t("settings.departments.title"),
};
/** For holders of the operation, never while acting: the server refuses changes then. */
const DOCUMENTS_ITEM: NavItem = {
  to: "/settings/documents",
  label: t("settings.documents.title"),
};
/** For admins, who alone change permission profiles and give them. */
const PERMISSIONS_ITEM: NavItem = {
  to: "/settings/permissions",
  label: t("settings.permissions.nav"),
};
const EMAIL_ITEM: NavItem = { to: "/settings/email", label: t("settings.email.title") };
/** For the owner on live, never in a sandbox. */
const SANDBOXES_ITEM: NavItem = { to: "/settings/sandboxes", label: t("sandboxes.title") };
/** For the owner outside the demo, whose owner exits the demo instead. */
const WORKSPACE_ITEM: NavItem = { to: "/settings/workspace", label: t("settings.workspace.title") };

type Props = {
  /** What the person's agent is doing, shown at the Your agent dot while it is connected. */
  agentActivity: ReactNode;
};

/**
 * The app menu, or the Settings menu while a settings page is open. On wide screens both
 * sit side by side in one strip that slides between them.
 */
export function LeftNav({ agentActivity }: Props) {
  const me = useViewer();
  const { me: session, mode } = useRouteContext({ from: "__root__" });
  const demoPresent = useDemoPresent();
  const inSettings = useInSettings();
  const tasksNeedingYou = useTasksNeedingYou() ?? 0;
  const agentConnected = Boolean(
    useQuery(LeftNavAgentConnectionDocument, { fetchPolicy: "cache-first" }).data
      ?.myAgentConnection,
  );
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
    ...appMenuItems.useParts().flat(),
    ...useManualProcessItems(),
    ...useAppPageItems(),
    {
      to: "/agent",
      label: t("nav.yourAgent"),
      icon: Robot,
      dotLabel: agentConnected ? t("nav.agentConnected") : undefined,
      besideDot: agentConnected && !inSettings ? agentActivity : undefined,
    },
  ];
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
    ...(me.operations.includes("MANAGE_PERMISSIONS") && !session?.actingAs
      ? [PERMISSIONS_ITEM]
      : []),
  ];
  const systemItems = managesWorkspace
    ? [
        EMAIL_ITEM,
        ...(me.operations.includes("DEVELOP_MODULES") && mode !== "SANDBOX"
          ? [SANDBOXES_ITEM]
          : []),
        ...(me.operations.includes("RESET_WORKSPACE") && demoPresent === false
          ? [WORKSPACE_ITEM]
          : []),
      ]
    : [];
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
          <NavList label={t("nav.label")} items={appItems} />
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

/** The menu entries of the manual processes the build's modules declare, by position. */
/** One entry per app page with a menu entry, of the modules that run, in menu order. */
function useAppPageItems(): NavItem[] {
  const entries = useQuery(AppMenuDocument, { fetchPolicy: "cache-first" }).data?.appMenu;
  return (entries ?? []).map(({ id, path, label }) => ({
    id,
    to: "/$",
    params: { _splat: path.slice(1) },
    label,
    icon: AppWindow,
  }));
}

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
            label: menu.label,
            icon: AppWindow,
          },
        ]
      : [],
  );
}
