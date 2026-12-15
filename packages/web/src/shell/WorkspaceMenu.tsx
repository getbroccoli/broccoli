import { useQuery } from "@apollo/client/react";
import { ArrowCounterClockwise, CaretDown, GearSix } from "@phosphor-icons/react";
import { Link, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { WorkspaceMenuDocument } from "@getbroccoli/web-sdk/graphql";
import { useViewer } from "@getbroccoli/web-sdk/people";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { ModuleOptionsSettingsDocument } from "@/__generated__/graphql";
import { ExitDemoDialog, useDemoPresent } from "@/features/demo";
import { t } from "@/i18n";
import { useFavicon } from "@/lib/useFavicon";

import { CompanyLogo } from "./CompanyLogo";
import { useMenuFinalFocus } from "./useMenuFinalFocus";
import { WorkspaceName } from "./WorkspaceName";

/** The operations, besides workspace settings and module options, that open a Settings page of their own. */
const SETTINGS_OPERATIONS = [
  "MANAGE_PERMISSIONS",
  "employees.MANAGE_TERMS",
  "timeOff.MANAGE_SETTINGS",
  "documents.MANAGE_CATEGORIES",
  "MANAGE_LABELS",
  "TURN_MODULES_ON_AND_OFF",
];

/** The workspace menu: the company's name and logo, and the actions on the whole workspace. */
export function WorkspaceMenu() {
  const me = useViewer();
  const { mode } = useRouteContext({ from: "__root__" });
  const demoPresent = useDemoPresent();
  const company = useQuery(WorkspaceMenuDocument).data?.company;
  useFavicon(company?.logoUrl);
  const { onOpenChange, finalFocus } = useMenuFinalFocus();
  // Outside the menu, which closes when an item is chosen.
  const [exitingDemo, setExitingDemo] = useState(false);
  const logo = <CompanyLogo url={company?.logoUrl} />;
  const managesWorkspace = me.operations.includes("MANAGE_WORKSPACE");
  // Without workspace settings, Settings opens on the module settings and module options the person changes.
  const changesModuleOptions = !!useQuery(ModuleOptionsSettingsDocument, { skip: managesWorkspace })
    .data?.moduleOptions.length;
  const opensSettingsPage = SETTINGS_OPERATIONS.some((operation) =>
    me.operations.includes(operation),
  );
  const canManage = managesWorkspace || changesModuleOptions || opensSettingsPage;
  const canReset = me.operations.includes("RESET_WORKSPACE");

  return (
    <>
      <DropdownMenu onOpenChange={onOpenChange}>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="group/workspace flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-foreground/5 aria-expanded:bg-foreground/5"
            >
              {logo}
              <WorkspaceName
                company={company}
                className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight"
              />
              {mode === "SANDBOX" && (
                <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                  {t("sandbox.banner.label")}
                </span>
              )}
              <CaretDown
                size={11}
                weight="bold"
                className="text-muted-foreground transition-transform group-aria-expanded/workspace:rotate-180"
              />
            </button>
          }
        />
        <DropdownMenuContent align="start" className="w-60" finalFocus={finalFocus}>
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex items-center gap-2 px-2 py-2">
              {logo}
              <WorkspaceName
                company={company}
                className="truncate text-[13px] font-semibold text-foreground"
              />
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          {canManage && <DropdownMenuSeparator />}
          {canManage && (
            <DropdownMenuItem render={<Link to="/settings" />}>
              <GearSix size={14} />
              {t("settings.title")}
            </DropdownMenuItem>
          )}
          {demoPresent && canReset && (
            <DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{t("demo.menu.label")}</DropdownMenuLabel>
              <DropdownMenuItem variant="destructive" onClick={() => setExitingDemo(true)}>
                <ArrowCounterClockwise size={14} />
                {t("demo.exit.open")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ExitDemoDialog open={exitingDemo} onOpenChange={setExitingDemo} />
    </>
  );
}
