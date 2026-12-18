import { useState } from "react";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";

import type { PermissionProfile } from "../../cache";
import { extraGrantsOf, withoutGrant } from "../profileDraft";
import type { ProfileGrant } from "../profileGrid";

/** The editor's record-restricted and other grants, loaded with the profile and removed by Remove. */
export function useExtraGrants(
  profile: PermissionProfile | null,
  objects: PermissionSettingsQuery["permissionProfiles"]["objects"],
  onEdit: () => void,
) {
  const [extraGrants, setExtraGrants] = useState<ProfileGrant[]>(() =>
    extraGrantsOf(profile, objects),
  );
  const removeExtraGrant = (grant: ProfileGrant) => {
    onEdit();
    setExtraGrants((current) => withoutGrant(current, grant));
  };
  return { extraGrants, removeExtraGrant };
}
