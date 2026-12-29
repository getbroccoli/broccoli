import { useQuery } from "@apollo/client/react";

import { ModuleProfilesDocument, type ModuleProfilesQuery } from "@/__generated__/graphql";

/** A permission profile a module declares, which admins give beside Admin. */
export type ModuleProfile = ModuleProfilesQuery["moduleProfiles"][number];

/** The profiles the build's modules declare, in load order; undefined until they load. */
export function useModuleProfiles(): readonly ModuleProfile[] | undefined {
  return useQuery(ModuleProfilesDocument).data?.moduleProfiles;
}
