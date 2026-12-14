import type { ApolloClient } from "@apollo/client";
import type { Viewer } from "@getbroccoli/web-sdk/people";

import type { Mode } from "@/__generated__/graphql";

import { allowedSettingsPaths, type SettingsMenuItem } from "./allowedSettingsPaths";
import { readModuleOptionsPages } from "./ModuleOptionsSettings";

/**
 * The Settings paths the person may open without `MANAGE_WORKSPACE`, in menu order, read from the
 * modules' Settings menu items and module options pages of the modules this build runs.
 */
export async function readAllowedSettingsPaths(
  apolloClient: ApolloClient,
  me: Pick<Viewer, "operations">,
  parts: readonly SettingsMenuItem[],
  actingAs: boolean,
  mode: Mode,
): Promise<string[]> {
  const moduleIds = await readModuleOptionsPages(apolloClient);
  return allowedSettingsPaths(
    me,
    parts,
    moduleIds.map((moduleId) => `/settings/modules/${encodeURIComponent(moduleId)}`),
    actingAs,
    mode,
  );
}
