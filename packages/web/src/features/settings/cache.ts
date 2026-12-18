import type { ApolloCache } from "@apollo/client";
import { evictRecord } from "@getbroccoli/web-sdk/data";

import {
  ModuleProfilesDocument,
  PermissionSettingsDocument,
  type PermissionProfileFieldsFragment,
} from "@/__generated__/graphql";
import { forgetSession } from "@/apollo";
import { forgetProfileAssignments } from "@/features/employees";
import { forgetRecordTypes } from "@/features/records";

/** Removes a deleted department from every cached list. */
export function forgetDepartment(cache: ApolloCache, id: string): void {
  evictRecord(cache, "Department", id);
}

/** A permission profile as the settings list shows it, with its saved grants. */
export type PermissionProfile = PermissionProfileFieldsFragment;

/** Whether a profile is a stored custom one. */
export function isCustomProfile(profile: { key: string }): boolean {
  return isCustomProfileKey(profile.key);
}

/** The built-in profiles the advanced editor changes; Owner and module profiles stay read-only. */
const EDITABLE_BUILT_IN_KEYS = new Set(["EMPLOYEE", "ADMIN"]);

/** Whether the advanced editor opens a profile: a custom one, Employee or Admin. */
export function isEditableProfile(profile: { key: string }): boolean {
  return isCustomProfile(profile) || EDITABLE_BUILT_IN_KEYS.has(profile.key);
}

/** Whether a profile is a module's own read-only profile, whose core grants an admin may review and remove. */
export function isModuleProfile(profile: { key: string; builtIn: boolean }): boolean {
  return !profile.builtIn && !isCustomProfile(profile);
}

/** Removes a deleted location from every cached list. */
export function forgetLocation(cache: ApolloCache, id: string): void {
  evictRecord(cache, "Location", id);
}

/**
 * Drops what a changed custom field leaves stale: the definitions the settings pages read, the
 * field lists a person's panel and a task's panel show, and the record types a page part reads.
 */
export function forgetCustomFields(cache: ApolloCache): void {
  cache.evict({ id: "ROOT_QUERY", fieldName: "customFields" });
  cache.evict({ id: "ROOT_QUERY", fieldName: "customFieldRecords" });
  forgetRecordTypes(cache);
  // Apollo types the snapshot as unknown; it holds one entry per cached object, by its cache id.
  for (const id of Object.keys(cache.extract() as Record<string, unknown>)) {
    if (id.startsWith("Employee:") || id.startsWith("Task:")) {
      cache.evict({ id, fieldName: "fields" });
    }
  }
  cache.gc();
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
  forgetProfileAssignments(cache, [id]);
}

/**
 * Puts a saved profile in the cached list in the server's order: the code profiles as they are,
 * then the custom ones by label; a list not in the cache stays out of it. The caller may hold
 * the profile, so the session is read again too.
 */
export function rememberProfile(cache: ApolloCache, profile: PermissionProfile): void {
  forgetSession();
  cache.updateQuery({ query: PermissionSettingsDocument }, (data) => {
    if (!data) return data;
    const profiles = data.permissionProfiles.profiles;
    const updated = profiles.some(({ key }) => key === profile.key)
      ? profiles.map((one) => (one.key === profile.key ? profile : one))
      : [...profiles, profile];
    const custom = updated.filter(isCustomProfile).sort(byLabel);
    return {
      permissionProfiles: {
        ...data.permissionProfiles,
        profiles: [...updated.filter((one) => !isCustomProfile(one)), ...custom],
      },
    };
  });
  rememberModuleProfile(cache, profile);
}

/** Puts a saved module or custom profile in the cached list the give pickers read, so it appears without a refetch. */
function rememberModuleProfile(cache: ApolloCache, profile: PermissionProfile): void {
  // Built-ins take their label from code, so the pickers keep naming Admin themselves.
  if (profile.builtIn) return;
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
