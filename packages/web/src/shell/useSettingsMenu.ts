import { useQuery } from "@apollo/client/react";
import { useRouteContext } from "@tanstack/react-router";

import { ModuleOptionsSettingsDocument } from "@/__generated__/graphql";

import { settingsMenuItems } from "./moduleMenus";
import { settingsMenuOf, type SettingsMenu } from "./settingsMenu";
import { useInSettings } from "./useInSettings";

/** The Settings entries the signed-in person may open. */
export function useSettingsMenu(): SettingsMenu {
  const { me, mode } = useRouteContext({ from: "__root__" });
  const operations = me?.operations ?? [];
  // Outside Settings the menu only says whether there is anything to open, which workspace settings answer alone.
  const skip = !useInSettings() && operations.includes("MANAGE_WORKSPACE");
  const moduleOptions = useQuery(ModuleOptionsSettingsDocument, { skip }).data?.moduleOptions ?? [];
  const parts = settingsMenuItems.useParts().flat();
  return settingsMenuOf({ ...me, operations }, mode, parts, moduleOptions);
}
