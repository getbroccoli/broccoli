import { invalidInput } from "@getbroccoli/sdk";
import { reachesRecordValue, type ProfileDefinitions, type Scope } from "@getbroccoli/sdk/security";

import { definedLabel } from "../../permissions";

/** A profile and whose documents in a category its read grants reach. */
export interface DocumentCategoryReach {
  profileKey: string;
  profileLabel: string;
  /** Each scope once, in grant order. */
  scopes: Scope[];
}

/** A category as the reach decisions see it. */
export interface DocumentCategoryValue {
  key: string;
  sensitive: boolean;
}

/** The one category of each kind a setup without categories creates; the app shows no category there. */
export const GENERAL_CATEGORY_KEYS = {
  EMPLOYEE_DOCUMENTS: "general_employee",
  COMPANY_DOCUMENTS: "general_company",
} as const;

export function isGeneralCategory(key: string): boolean {
  return Object.values<string>(GENERAL_CATEGORY_KEYS).includes(key);
}

/** Whether one kind's files are kept in categories; without them they all share one access. */
export function keepsCategories(categories: readonly { key: string }[]): boolean {
  return categories.some(({ key }) => !isGeneralCategory(key));
}

/** A category name another category has, ignoring case and outer spaces. */
export class DocumentCategoryNameTakenError extends Error {}

/** The longest category name a person may type, in characters. */
const MAX_NAME_LENGTH = 100;

const CONTROL_CHARACTER = /\p{Cc}/u;

/** A category or folder name as stored: NFC, trimmed, 1 to 100 characters and no control characters; INVALID_INPUT otherwise. */
export function parseFolderName(raw: string): string {
  const name = raw.normalize("NFC").trim();
  if (name.length === 0) throw invalidInput([{ field: "name", code: "required" }]);
  if (name.length > MAX_NAME_LENGTH) throw invalidInput([{ field: "name", code: "too_long" }]);
  if (CONTROL_CHARACTER.test(name)) throw invalidInput([{ field: "name", code: "invalid" }]);
  return name;
}

/** The active profiles whose document read grants reach the category; the owner is never listed. */
export function categoryReach(
  definitions: ProfileDefinitions,
  category: DocumentCategoryValue,
): DocumentCategoryReach[] {
  return profilesReaching(definitions, category.key, category.sensitive);
}

/**
 * The profiles that would reach the category, or more of it, if it were ordinary, each with its
 * scopes as they would be; empty while the category is ordinary.
 */
export function gainsIfOrdinary(
  definitions: ProfileDefinitions,
  category: DocumentCategoryValue,
): DocumentCategoryReach[] {
  if (!category.sensitive) return [];
  const ordinary = profilesReaching(definitions, category.key, false);
  return withMissingScopes(ordinary, profilesReaching(definitions, category.key, true));
}

/**
 * The profiles that would reach the category, or some of it, no longer if it were sensitive, each
 * with the scopes it would lose; empty while the category is sensitive.
 */
export function losesIfSensitive(
  definitions: ProfileDefinitions,
  category: DocumentCategoryValue,
): DocumentCategoryReach[] {
  if (category.sensitive) return [];
  const kept = scopesByProfile(profilesReaching(definitions, category.key, true));
  return profilesReaching(definitions, category.key, false).flatMap((reach) => {
    const scopes = reach.scopes.filter((scope) => !kept.get(reach.profileKey)?.includes(scope));
    return scopes.length === 0 ? [] : [{ ...reach, scopes }];
  });
}

/** The profiles whose document read grants reach this record value, a profile reaching none left out. */
function profilesReaching(
  definitions: ProfileDefinitions,
  key: string,
  sensitive: boolean,
): DocumentCategoryReach[] {
  const record = { property: "category", value: key, sensitive };
  return Object.entries(definitions).flatMap(([profileKey, definition]) => {
    if (!definition || profileKey === "OWNER") return [];
    const scopes = [
      ...new Set(
        definition.grants
          .filter((grant) => reachesRecordValue(grant, "document", "read", record, false))
          .map(({ scope }) => scope),
      ),
    ];
    return scopes.length === 0
      ? []
      : [{ profileKey, profileLabel: definedLabel(profileKey, definition.label), scopes }];
  });
}

/** The profiles of `ordinary` holding a scope `current` does not give them. */
function withMissingScopes(
  ordinary: readonly DocumentCategoryReach[],
  current: readonly DocumentCategoryReach[],
): DocumentCategoryReach[] {
  const now = scopesByProfile(current);
  return ordinary.filter(({ profileKey, scopes }) =>
    scopes.some((scope) => !now.get(profileKey)?.includes(scope)),
  );
}

function scopesByProfile(reach: readonly DocumentCategoryReach[]): Map<string, Scope[]> {
  return new Map(reach.map(({ profileKey, scopes }) => [profileKey, scopes]));
}
