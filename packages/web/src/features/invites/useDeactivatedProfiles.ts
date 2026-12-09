import { useQuery } from "@apollo/client/react";

import { DeactivatedProfilesDocument } from "@/__generated__/graphql";

/** The profiles switched off: a deactivated one cannot be given, only removed by someone who holds it. */
export function useDeactivatedProfiles(): ReadonlySet<string> {
  const profiles = useQuery(DeactivatedProfilesDocument).data?.permissionProfiles.profiles ?? [];
  return new Set(profiles.filter(({ active }) => !active).map(({ key }) => key));
}
