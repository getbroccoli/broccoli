import type { ApolloCache } from "@apollo/client";

import {
  ModulesSettingsDocument,
  type OptionalModuleFieldsFragment,
} from "@/__generated__/graphql";

/** One optional module as Settings › Manage modules lists it. */
export type OptionalModule = OptionalModuleFieldsFragment;

/** Puts a switched module's new state in the cached list, which shows it until Broccoli restarts. */
export function rememberSwitchedModule(cache: ApolloCache, optionalModule: OptionalModule): void {
  cache.updateQuery({ query: ModulesSettingsDocument }, (data) =>
    data
      ? {
          optionalModules: data.optionalModules.map((one) =>
            one.moduleId === optionalModule.moduleId ? optionalModule : one,
          ),
        }
      : data,
  );
}
