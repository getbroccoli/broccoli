import type { PermissionSettingsQuery } from "@/__generated__/graphql";

import { isCustomProfile, type PermissionProfile } from "../cache";
import { ticksOfProfile } from "../PermissionSettings/profileDraft";
import {
  offersSensitiveFieldChoice,
  type SensitiveFieldChoice,
  sensitiveFieldChoiceOf,
} from "../PermissionSettings/sensitiveFieldChoice";

type Objects = PermissionSettingsQuery["permissionProfiles"]["objects"];

/**
 * The drawer's profiles, in their order: Employee, Admin, every active custom profile, and a
 * deactivated one that still names the field, so an admin can untick it there.
 */
export function sensitiveFieldProfiles(
  profiles: readonly PermissionProfile[],
  objects: Objects,
  object: string,
  fieldId: string | null,
): readonly PermissionProfile[] {
  return profiles.filter(
    (profile) =>
      profile.key === "EMPLOYEE" ||
      profile.key === "ADMIN" ||
      (isCustomProfile(profile) &&
        (profile.active || namesField(profile, objects, object, fieldId))),
  );
}

/** Each offered profile's choice of the field, read from the grants it holds. */
export function sensitiveChoicesOf(
  profiles: readonly PermissionProfile[],
  objects: Objects,
  object: string,
  fieldId: string,
): Record<string, SensitiveFieldChoice> {
  return Object.fromEntries(
    profiles.map((profile) => [
      profile.key,
      sensitiveFieldChoiceOf(ticksOfProfile(profile, objects)[object] ?? {}, fieldId),
    ]),
  );
}

/** Whether the profile views the object, so the drawer may name the field there. */
export function profileViewsObject(
  profile: PermissionProfile,
  objects: Objects,
  object: string,
): boolean {
  return offersSensitiveFieldChoice(ticksOfProfile(profile, objects)[object] ?? {});
}

/** Whether the profile names the field in its View or Edit on the object; a field not saved yet has no name. */
function namesField(
  profile: PermissionProfile,
  objects: Objects,
  object: string,
  fieldId: string | null,
): boolean {
  if (fieldId === null) return false;
  const choice = sensitiveFieldChoiceOf(ticksOfProfile(profile, objects)[object] ?? {}, fieldId);
  return choice.view || choice.edit;
}
