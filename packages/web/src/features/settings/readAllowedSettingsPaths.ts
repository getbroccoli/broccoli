import type { ApolloClient } from "@apollo/client";

import type { Mode } from "@/__generated__/graphql";
import { settingsMenuItems, settingsMenuOf, settingsPathsOf } from "@/shell";

import { readModuleOptionsPages } from "./ModuleOptionsSettings";

interface SettingsGate {
  me: Parameters<typeof settingsMenuOf>[0];
  apolloClient: ApolloClient;
  enabledModules: ReadonlySet<string>;
  mode: Mode;
}

/** The Settings paths the person may open, in menu order, for the routes' gates. */
export async function readAllowedSettingsPaths({
  me,
  apolloClient,
  enabledModules,
  mode,
}: SettingsGate): Promise<string[]> {
  const parts = settingsMenuItems.partsOf(enabledModules).flat();
  const moduleOptions = await readModuleOptionsPages(apolloClient);
  return settingsPathsOf(settingsMenuOf(me, mode, parts, moduleOptions));
}
