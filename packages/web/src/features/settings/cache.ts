import type { ApolloCache } from "@apollo/client";
import { evictRecord } from "@broccoli/web-sdk/data";

import {
  ModuleProfilesDocument,
  PermissionSettingsDocument,
  type PermissionProfileFieldsFragment,
} from "@/__generated__/graphql";
import { forgetEmployeeLists } from "@/features/employees";

/** Removes a deleted department from every cached list. */
export function forgetDepartment(cache: ApolloCache, id: string): void {
  evictRecord(cache, "Department", id);
}

/** A permission profile as the settings list shows it, with its saved grants. */
export type PermissionProfile = PermissionProfileFieldsFragment;

/** Whether a profile is a stored custom one, the only kind the advanced editor changes. */
export function isCustomProfile(profile: { key: string }): boolean {
  return isCustomProfileKey(profile.key);
}

/** Removes a deleted location from every cached list. */
export function forgetLocation(cache: ApolloCache, id: string): void {
  evictRecord(cache, "Location", id);
}

/** Drops cached terms, so an open stack fetches them again, or lists leave them out once deleted. */
export function forgetTerms(cache: ApolloCache, id: string): void {
  evictRecord(cache, "Terms", id);
}

/** Removes a deleted profile from the cached settings list, the give pickers and the cache itself. */
export function forgetProfile(cache: ApolloCache, id: string): void {
  cache.updateQuery({ query: PermissionSettingsDocument }, (data) =>
    data
      ? {
          permissionProfiles: {
            ...data.permissionProfiles,
            profiles: data.permissionProfiles.profiles.filter((profile) => profile.id !== id),
          },
        }
      : data,
  );
  cache.updateQuery({ query: ModuleProfilesDocument }, (data) =>
    data ? { moduleProfiles: data.moduleProfiles.filter((profile) => profile.id !== id) } : data,
  );
  evictRecord(cache, "PermissionProfile", id);
}

/**
 * Drops what a change to a profile's holders leaves stale: the cached people lists and its
 * count, so both read again when next shown.
 */
export function forgetProfileHolders(cache: ApolloCache, id: string): void {
  forgetEmployeeLists(cache);
  const profileId = cache.identify({ __typename: "PermissionProfile", id });
  if (profileId) cache.evict({ id: profileId, fieldName: "peopleCount" });
}

/**
 * Puts a saved profile in the cached list in the server's order: the code profiles as they are,
 * then the custom ones by label; a list not in the cache stays out of it.
 */
export function rememberProfile(cache: ApolloCache, profile: PermissionProfile): void {
  cache.updateQuery({ query: PermissionSettingsDocument }, (data) => {
    if (!data) return data;
    const profiles = data.permissionProfiles.profiles.filter(({ key }) => key !== profile.key);
    const custom = [...profiles.filter(isCustomProfile), profile].sort(byLabel);
    return {
      permissionProfiles: {
        ...data.permissionProfiles,
        profiles: [...profiles.filter((one) => !isCustomProfile(one)), ...custom],
      },
    };
  });
  rememberModuleProfile(cache, profile);
}

/** Puts a saved profile in the cached list the give pickers read, so it appears without a refetch. */
function rememberModuleProfile(cache: ApolloCache, profile: PermissionProfile): void {
  cache.updateQuery({ query: ModuleProfilesDocument }, (data) => {
    if (!data) return data;
    const others = data.moduleProfiles.filter(({ id }) => id !== profile.key);
    const added = {
      __typename: "ModuleProfile" as const,
      id: profile.key,
      label: profile.label,
      description: profile.description ?? "",
    };
    const custom = [...others.filter(({ id }) => isCustomProfileKey(id)), added].sort(byLabel);
    return { moduleProfiles: [...others.filter(({ id }) => !isCustomProfileKey(id)), ...custom] };
  });
}

/** The server's label order for custom profiles, which the list shows until it next loads. */
function byLabel(left: { label: string }, right: { label: string }): number {
  return left.label.toLowerCase() < right.label.toLowerCase() ? -1 : 1;
}

/** A workspace custom profile's key: `custom.` and a UUID, never a module's longer namespace. */
const CUSTOM_PROFILE_KEY = /^custom\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function isCustomProfileKey(key: string): boolean {
  return CUSTOM_PROFILE_KEY.test(key);
}
