import type { PermissionSettingsQuery } from "@/__generated__/graphql";

import { isCustomProfile, type PermissionProfile } from "../cache";
import { ticksOfProfile } from "../PermissionSettings/profileDraft";
import {
  offersSensitiveFieldChoice,
  type SensitiveFieldChoice,
  sensitiveFieldChoiceOf,
} from "../PermissionSettings/sensitiveFieldChoice";

type Objects = PermissionSettingsQuery["permissionProfiles"]["objects"];

/** The profiles the drawer offers a sensitive field to: Employee, Admin and the active custom ones. */
export function sensitiveFieldProfiles(
  profiles: readonly PermissionProfile[],
): readonly PermissionProfile[] {
  return profiles.filter(
    (profile) =>
      profile.key === "EMPLOYEE" ||
      profile.key === "ADMIN" ||
      (profile.active && isCustomProfile(profile)),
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
