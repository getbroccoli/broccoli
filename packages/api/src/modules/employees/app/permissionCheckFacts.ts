import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { WriteMode } from "@getbroccoli/sdk/records";
import {
  type EmployeeDirectory,
  type Grant,
  isInRecordScope,
  type PermissionObject,
  type PermissionProfile,
  PrincipalSecurityContext,
  type ProfileDefinitions,
  profilesOf,
  type RecordAction,
  type Scope,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { createOwnerService, type ActingAsService } from "../../../core/instance";
import { createWriteModeService } from "../../../core/records";
import {
  liveProfilesOf,
  permissionProfileRepository,
  readListedProfileDefinitions,
  readProfileDefinitions,
  readRemovedBuiltInGrants,
} from "../../../core/security";
import { employeeRepository, inviteRepository } from "../db";
import {
  explainPermission,
  type FixedRule,
  type PermissionExplanation,
  type ProfileGrantOf,
} from "../domain";
import { employeeDirectory } from "./employeeDirectory";

const owners = createOwnerService();
const writeModes = createWriteModeService();

/** The parsed question: the input's ids, object, action and field, checked against the catalog. */
export interface ParsedPermissionCheck {
  personId: string;
  subjectId: string;
  object: PermissionObject;
  action: RecordAction;
  field: string | null;
  sensitive: boolean;
  sensitiveFields: readonly string[];
}

/** What `explainPermission` reads; the facts below fill it from the verdict and the person's grants. */
export type PermissionQuestion = Parameters<typeof explainPermission>[0];

/**
 * Everything the explanation needs about the person and subject: the verdict from the real security
 * context, their held and removed grants, the scopes that reach the subject and any fixed rule; null
 * when the caller could not read the person or subject.
 */
export async function readPermissionCheckFacts(
  ctx: SecurityContext,
  orm: Orm,
  profiles: ProfileDefinitions,
  question: ParsedPermissionCheck,
  actingAs: ActingAsService,
): Promise<PermissionQuestion | null> {
  const [definitions, listed, owner] = await Promise.all([
    readProfileDefinitions(orm, profiles),
    readListedProfileDefinitions(orm, profiles),
    owners.readOwner(orm),
  ]);
  const people = await readCheckPeople(
    ctx,
    orm,
    question,
    { active: definitions, listed },
    owner?.userId ?? null,
  );
  if (!people) return null;
  const directory = employeeDirectory(orm);
  // This context answers questions about the person; it never reads or writes a record.
  const testedContext = PrincipalSecurityContext.user(testedUserOf(people.person), directory, {
    profiles: definitions,
  });
  const [reachingScopes, removed] = await Promise.all([
    reachingScopesOf(directory, question.personId, question.subjectId),
    readRemovedBuiltInGrants(orm, profiles),
  ]);
  const verdict = await verdictOf(testedContext, question, question.subjectId, actingAs);
  return {
    allowed: verdict.allowed,
    writeMode: verdict.writeMode,
    action: question.action,
    object: question.object,
    field: question.field,
    sensitive: question.sensitive,
    heldGrants: heldGrantsOf(definitions, people.person.profiles),
    removedGrants: removedGrantsOf(removed, people.person.profiles),
    reachingScopes,
    fixedRule: fixedRuleOf(question, people.person, people.subject),
  };
}

/** Whether the explanation would name an allowing grant the verdict refused, or no grant it allowed. */
export function explanationDisagrees(
  question: PermissionQuestion,
  explanation: PermissionExplanation,
): boolean {
  if (question.allowed) {
    return explanation.reason === "ALLOWED_BY_GRANT" && explanation.profile === null;
  }
  if (explanation.reason !== "REFUSED_NO_GRANT") return false;
  // Asked as allowed, the same domain function says whether a grant would have named and reached.
  return explainPermission({ ...question, allowed: true, writeMode: null }).profile !== null;
}

/** One person the check reads, with the profiles they hold now and whether they are the owner. */
interface CheckedPerson {
  employee: Employee;
  profiles: PermissionProfile[];
  isOwner: boolean;
}

/** What each employee's profiles come from: what their user stores, and their open invite before joining. */
interface ProfileSources {
  stored: Map<string, PermissionProfile[]>;
  invited: Map<string, PermissionProfile[]>;
}

/**
 * The person and subject, the subject with the live profiles the fixed rule counts; null when
 * either is unknown or unreadable.
 */
async function readCheckPeople(
  ctx: SecurityContext,
  orm: Orm,
  question: ParsedPermissionCheck,
  definitions: { active: ProfileDefinitions; listed: ProfileDefinitions },
  ownerUserId: string | null,
): Promise<{ person: CheckedPerson; subject: CheckedPerson } | null> {
  const scope = await ctx.recordScope("employee", "read");
  if (!isInRecordScope(scope, question.personId) || !isInRecordScope(scope, question.subjectId)) {
    return null;
  }
  const ids = [...new Set([question.personId, question.subjectId])];
  const employees = await employeeRepository(orm).findByIds(ids);
  const byId = new Map(employees.map((employee) => [employee.id, employee]));
  const person = byId.get(question.personId);
  const subject = byId.get(question.subjectId);
  if (!person || !subject) return null;
  const sources = await readProfileSources(orm, employees);
  const live = liveProfilesOf(
    new Map(employees.map(({ id, userId }) => [id, userId])),
    sources.stored,
    ownerUserId,
    definitions.active,
  );
  return {
    person: checkedPersonOf(
      person,
      heldProfilesOf(person, sources, ownerUserId, definitions.listed),
      ownerUserId,
    ),
    subject: checkedPersonOf(subject, live.get(subject.id)!, ownerUserId),
  };
}

/** Each user's stored profiles and each unjoined employee's open invite profiles, read once for both. */
async function readProfileSources(
  orm: Orm,
  employees: readonly Employee[],
): Promise<ProfileSources> {
  const userIds = employees.flatMap(({ userId }) => (userId === null ? [] : [userId]));
  const unjoined = employees.flatMap(({ id, userId }) => (userId === null ? [id] : []));
  const [stored, openInvites] = await Promise.all([
    permissionProfileRepository(orm).findProfiles(userIds),
    unjoined.length > 0 ? inviteRepository(orm).findOpen(unjoined) : Promise.resolve([]),
  ]);
  return {
    stored,
    invited: new Map(openInvites.map(({ employeeId, profiles }) => [employeeId, profiles])),
  };
}

/** What the person would hold now: their stored profiles for one who joined, their open invite's before. */
function heldProfilesOf(
  { id, userId }: Employee,
  { stored, invited }: ProfileSources,
  ownerUserId: string | null,
  listed: ProfileDefinitions,
): PermissionProfile[] {
  return profilesOf(
    userId === null ? (invited.get(id) ?? []) : (stored.get(userId) ?? []),
    userId !== null && userId === ownerUserId,
    listed,
  );
}

function checkedPersonOf(
  employee: Employee,
  profiles: PermissionProfile[],
  ownerUserId: string | null,
): CheckedPerson {
  return { employee, profiles, isOwner: ownerUserId !== null && employee.userId === ownerUserId };
}

/** The signed-in user the tested context acts as, with an empty id for a person who hasn't joined. */
function testedUserOf(person: CheckedPerson) {
  return {
    userId: person.employee.userId ?? "",
    email: person.employee.email,
    isOwner: person.isOwner,
    permissionProfiles: person.profiles,
    employeeId: person.employee.id,
  };
}

/** The verdict from the real security context: scope, write mode, record access or actable people. */
async function verdictOf(
  testedContext: SecurityContext,
  question: ParsedPermissionCheck,
  subjectId: string,
  actingAs: ActingAsService,
): Promise<{ allowed: boolean; writeMode: WriteMode | null }> {
  switch (question.action) {
    case "read": {
      const scope =
        question.sensitive && question.field !== null
          ? await testedContext.sensitiveFieldScope(question.object, "read", question.field)
          : await testedContext.recordScope(question.object, "read");
      return { allowed: isInRecordScope(scope, subjectId), writeMode: null };
    }
    case "create": {
      const mode = (
        await writeModes.writeModes(testedContext, question.object, "create", [subjectId])
      ).get(subjectId)!;
      return { allowed: mode !== "refused", writeMode: mode === "refused" ? null : mode };
    }
    case "update":
      return { allowed: await mayUpdate(testedContext, question, subjectId), writeMode: null };
    case "delete": {
      const access = (await testedContext.recordAccess(question.object, [subjectId])).get(
        subjectId,
      )!;
      return { allowed: access.canDelete, writeMode: null };
    }
    case "act_as":
      return {
        allowed: (await actingAs.actableEmployees(testedContext, [subjectId])).has(subjectId),
        writeMode: null,
      };
  }
}

/** Whether the person may update the subject, with the field going through `requireWrite`. */
async function mayUpdate(
  testedContext: SecurityContext,
  question: ParsedPermissionCheck,
  subjectId: string,
): Promise<boolean> {
  if (question.field === null) {
    return (await testedContext.recordAccess(question.object, [subjectId])).get(subjectId)!
      .canUpdate;
  }
  try {
    await testedContext.requireWrite(question.object, [subjectId], [question.field], {
      sensitiveFields: question.sensitiveFields,
    });
    return true;
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") return false;
    throw error;
  }
}

/** The scopes that reach the subject from the person, as `ScopeResolver` counts them. */
async function reachingScopesOf(
  directory: EmployeeDirectory,
  personId: string,
  subjectId: string,
): Promise<Scope[]> {
  const [reports, managers] = await Promise.all([
    directory.reportsBelow(personId),
    directory.managersAbove([personId]),
  ]);
  return [
    ...(personId === subjectId ? (["self"] as const) : []),
    ...(reports.some(({ id, depth }) => id === subjectId && depth === 1)
      ? (["direct_reports"] as const)
      : []),
    ...(reports.some(({ id }) => id === subjectId) ? (["all_reports"] as const) : []),
    ...((managers.get(personId) ?? []).includes(subjectId) ? (["managers"] as const) : []),
    "all",
  ];
}

/** Each held profile's effective grants, in held order. */
function heldGrantsOf(
  definitions: ProfileDefinitions,
  profiles: readonly PermissionProfile[],
): ProfileGrantOf[] {
  return profiles.flatMap((profile) =>
    (definitions[profile]?.grants ?? []).map((grant) => ({ profile, grant })),
  );
}

/** The removed built-in grants of the profiles the person holds, in held order. */
function removedGrantsOf(
  removed: ReadonlyMap<PermissionProfile, readonly Grant[]>,
  profiles: readonly PermissionProfile[],
): ProfileGrantOf[] {
  return profiles.flatMap((profile) =>
    (removed.get(profile) ?? []).map((grant) => ({ profile, grant })),
  );
}

/** The rule that refuses whatever the grants say, when one applies. */
function fixedRuleOf(
  question: ParsedPermissionCheck,
  person: CheckedPerson,
  subject: CheckedPerson,
): FixedRule | null {
  if (question.action === "delete" && question.object === "employee" && subject.isOwner) {
    return "REFUSED_OWNER_NEVER_DELETED";
  }
  if (question.action !== "act_as") return null;
  if (question.personId === question.subjectId) return "REFUSED_NEVER_ACTS_AS_THEMSELVES";
  const held = new Set(person.profiles);
  return subject.profiles.every((profile) => held.has(profile))
    ? null
    : "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES";
}
