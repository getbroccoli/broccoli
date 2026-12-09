import type { WriteMode } from "@broccoli/sdk/records";
import {
  type Grant,
  isWritableField,
  type PermissionProfile,
  type RecordAction,
  type Scope,
  wildcardFields,
} from "@broccoli/sdk/security";

/** Why a permission check allows or refuses, as Settings → Permissions → Test permissions shows it. */
export const PERMISSION_CHECK_REASONS = [
  "ALLOWED_BY_GRANT",
  "ALLOWED_AS_REQUEST_NEEDING_APPROVAL",
  "REFUSED_OWNER_NEVER_DELETED",
  "REFUSED_NEVER_ACTS_AS_THEMSELVES",
  "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES",
  "REFUSED_BUILT_IN_GRANT_REMOVED",
  "REFUSED_OUT_OF_REACH",
  "REFUSED_SENSITIVE_FIELD_NOT_NAMED",
  "REFUSED_NO_GRANT",
] as const;

/** One reason the check gives, its name saying what it is about and what it states. */
export type PermissionCheckReason = (typeof PERMISSION_CHECK_REASONS)[number];

/** A rule that refuses whatever a person's grants say. */
export type FixedRule = Extract<
  PermissionCheckReason,
  | "REFUSED_OWNER_NEVER_DELETED"
  | "REFUSED_NEVER_ACTS_AS_THEMSELVES"
  | "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES"
>;

/** One grant and the profile it comes from. */
export interface ProfileGrantOf {
  profile: PermissionProfile;
  grant: Grant;
}

/** Why the check gave its verdict: the profile, scopes or removed grant behind it, never a changed verdict. */
export interface PermissionExplanation {
  reason: PermissionCheckReason;
  profile: PermissionProfile | null;
  scopes: Scope[];
  removedGrant: string | null;
}

/** What the check asks about a person and what the caller found out before explaining the verdict. */
interface PermissionQuestion {
  allowed: boolean;
  /** How a create would write the record; null for the other actions. */
  writeMode: WriteMode | null;
  action: RecordAction;
  /** The catalog key the service parsed, compared with a grant's object. */
  object: string;
  field: string | null;
  /** Whether `field` is a sensitive custom field. */
  sensitive: boolean;
  heldGrants: readonly ProfileGrantOf[];
  /** The person's removed built-in grants, by the profile that would have given them. */
  removedGrants: readonly ProfileGrantOf[];
  /** The scopes that reach the subject. */
  reachingScopes: readonly Scope[];
  fixedRule: FixedRule | null;
}

/**
 * Explains the verdict `allowed` from the person's grants, reach and fixed rule. It names what would
 * have allowed the action, or why nothing did, and never changes the verdict.
 */
export function explainPermission(question: PermissionQuestion): PermissionExplanation {
  return question.allowed ? explainAllowed(question) : explainRefused(question);
}

/** An explanation that names no profile, scope or removed grant. */
function withoutGrant(reason: PermissionCheckReason): PermissionExplanation {
  return { reason, profile: null, scopes: [], removedGrant: null };
}

function explainAllowed(question: PermissionQuestion): PermissionExplanation {
  if (question.action === "create" && question.writeMode === "request") {
    return withoutGrant("ALLOWED_AS_REQUEST_NEEDING_APPROVAL");
  }
  const granting = question.heldGrants.find(
    (held) => names(held, question) && reaches(held, question),
  );
  if (!granting) {
    return withoutGrant("ALLOWED_BY_GRANT");
  }
  return {
    reason: "ALLOWED_BY_GRANT",
    profile: granting.profile,
    scopes: [granting.grant.scope],
    removedGrant: null,
  };
}

function explainRefused(question: PermissionQuestion): PermissionExplanation {
  if (question.fixedRule) {
    return withoutGrant(question.fixedRule);
  }
  const removed = question.removedGrants.find(
    (held) => names(held, question) && reaches(held, question),
  );
  if (removed) {
    return {
      reason: "REFUSED_BUILT_IN_GRANT_REMOVED",
      profile: removed.profile,
      scopes: [],
      removedGrant: removed.grant.key,
    };
  }
  const naming = question.heldGrants.filter((held) => names(held, question));
  if (naming.some((held) => reaches(held, question))) {
    // A grant reaches the subject, so the explanation disagrees with the verdict; name no reason.
    return withoutGrant("REFUSED_NO_GRANT");
  }
  if (naming.length > 0) {
    return {
      reason: "REFUSED_OUT_OF_REACH",
      profile: null,
      scopes: scopesInOrder(naming),
      removedGrant: null,
    };
  }
  if (question.sensitive) {
    return withoutGrant("REFUSED_SENSITIVE_FIELD_NOT_NAMED");
  }
  return withoutGrant("REFUSED_NO_GRANT");
}

/** Whether the grant covers the question's object, action and field. */
function names({ grant }: ProfileGrantOf, question: PermissionQuestion): boolean {
  if (grant.object !== question.object || !grant.actions.includes(question.action)) {
    return false;
  }
  if (question.field === null) {
    return true;
  }
  if (question.sensitive) {
    return grant.sensitiveFields?.includes(question.field) === true;
  }
  // A field limit narrows Edit only; a read grant names every ordinary field.
  if (question.action !== "update") {
    return true;
  }
  // A grant without a field list names no field; "*" names the ones its scope leaves open.
  const fields = grant.fields === "*" ? wildcardFields(grant.scope) : (grant.fields ?? []);
  return isWritableField(fields, question.field);
}

/** Whether the grant's scope reaches the subject. */
function reaches({ grant }: ProfileGrantOf, question: PermissionQuestion): boolean {
  return question.reachingScopes.includes(grant.scope);
}

/** The grants' scopes once each, from the person outwards. */
function scopesInOrder(grants: readonly ProfileGrantOf[]): Scope[] {
  const scopes = new Set(grants.map(({ grant }) => grant.scope));
  return RECORD_SCOPES.filter((scope) => scopes.has(scope));
}

/** The scopes in the order an answer lists them, nearest first. */
const RECORD_SCOPES: readonly Scope[] = [
  "self",
  "direct_reports",
  "all_reports",
  "managers",
  "all",
];
