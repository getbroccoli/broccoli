import { t } from "@/i18n";

import { LIST } from "../profileCoverage";

/** Why a permission check allows or refuses, in the words the GraphQL enum will carry when it exists. */
export type PermissionCheckReason =
  | "ALLOWED_BY_GRANT"
  | "ALLOWED_AS_REQUEST_NEEDING_APPROVAL"
  | "REFUSED_OWNER_NEVER_DELETED"
  | "REFUSED_NEVER_ACTS_AS_THEMSELVES"
  | "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES"
  | "REFUSED_BUILT_IN_GRANT_REMOVED"
  | "REFUSED_OUT_OF_REACH"
  | "REFUSED_SENSITIVE_FIELD_NOT_NAMED"
  | "REFUSED_NO_GRANT";

/** The verdict and the reason behind it, as the permission check query returns them. */
export interface PermissionCheck {
  allowed: boolean;
  reason: PermissionCheckReason;
  profile: string | null;
  scopes: string[];
  removedGrant: string | null;
}

/** The already-translated labels a check's answer needs: names, profile, scopes, field and grant. */
export interface CheckAnswerWords {
  person: string;
  profile: string;
  scopes: string[];
  action: string;
  object: string;
  field: string | null;
  subject: string;
  manager: string | null;
  grant: string | null;
  self: boolean;
}

/** One sentence saying whether the check allows the action, and why. */
export function checkAnswerText(check: PermissionCheck, words: CheckAnswerWords): string {
  switch (check.reason) {
    case "ALLOWED_BY_GRANT":
      return allowedByGrant(check, words);
    case "ALLOWED_AS_REQUEST_NEEDING_APPROVAL":
      return t("settings.permissions.check.request");
    case "REFUSED_OWNER_NEVER_DELETED":
      return t("settings.permissions.check.ownerDeletion");
    case "REFUSED_NEVER_ACTS_AS_THEMSELVES":
      return t("settings.permissions.check.actsAsSelf");
    case "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES":
      return t("settings.permissions.check.actsAsProfiles", { subject: words.subject });
    case "REFUSED_BUILT_IN_GRANT_REMOVED":
      return removedGrant(check, words);
    case "REFUSED_OUT_OF_REACH":
      return outOfReach(words);
    case "REFUSED_SENSITIVE_FIELD_NOT_NAMED":
      return t("settings.permissions.check.sensitiveField");
    case "REFUSED_NO_GRANT":
      return noGrant(words);
  }
}

/** The profile and scope that allow it, or a plain yes when the explanation names neither. */
function allowedByGrant(check: PermissionCheck, words: CheckAnswerWords): string {
  const scope = words.scopes[0];
  if (check.profile === null || scope === undefined) {
    return t("settings.permissions.check.allowedWithNoGrant");
  }
  return t("settings.permissions.check.allowedByGrant", { profile: words.profile, scope });
}

/** The switched-off built-in grant and its profile, or the profile alone when the label is missing. */
function removedGrant(check: PermissionCheck, words: CheckAnswerWords): string {
  const grant = words.grant ?? check.removedGrant;
  if (grant === null) {
    return t("settings.permissions.check.grantRemovedUnnamed", { profile: words.profile });
  }
  return t("settings.permissions.check.grantRemoved", { profile: words.profile, grant });
}

/** The scopes the person's grants reach, and why the subject is not among them. */
function outOfReach(words: CheckAnswerWords): string {
  const what =
    words.field === null ? `${words.action} ${words.object}` : `${words.action} ${words.field}`;
  return t("settings.permissions.check.outOfReach", {
    what,
    scopes: LIST.format(words.scopes.map(lowerFirst)),
    ending: reachEnding(words),
  });
}

/** Why the subject is outside the grants' reach: not themselves, no manager, or who they report to. */
function reachEnding(words: CheckAnswerWords): string {
  if (words.self) return t("settings.permissions.check.notThemselves");
  return words.manager === null
    ? t("settings.permissions.check.reportsToNobody", { subject: words.subject })
    : t("settings.permissions.check.reportsTo", {
        subject: words.subject,
        manager: words.manager,
      });
}

function noGrant(words: CheckAnswerWords): string {
  return t("settings.permissions.check.noGrant", {
    person: words.person,
    action: words.action,
    object: words.object,
  });
}

function lowerFirst(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}
