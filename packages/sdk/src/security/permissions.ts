import { invalidInput } from "../applicationError";
import type { ProfileDefinitions } from "./securityContext";

/** A named list of grants and operations; a user has the default one and any number of others. */
export type BuiltInProfile = "EMPLOYEE" | "ADMIN" | "OWNER";

/** A built-in profile or a module's, keyed `<module id>.<NAME>`. */
export type PermissionProfile = string;

/** The default profile: every user has it; it is never stored and never removed. */
export const DEFAULT_PROFILE = "EMPLOYEE";

/** The kinds of record permissions apply to; tests add their own by declaration merging. */
export interface PermissionObjects {
  employee: true;
  /** A person's working pattern; its subject is the person. */
  working_pattern: true;
  /** A person's time off and allowances; its subject is the person. */
  time_off: true;
  /** A set of terms; about nobody, so public, and only admins have a grant on it. */
  terms: true;
  /** A run of a process; its subject is the employee the run is about. */
  process_run: true;
  /** An employee's document; its subject is the employee. */
  document: true;
  /** A person's UK bank details; its subject is the person. */
  bank_account: true;
}

/** A kind of record permissions apply to. */
export type PermissionObject = keyof PermissionObjects;

/**
 * What can be done to one record of an object; `act_as` uses Broccoli as the employee, with their
 * rights instead of one's own.
 */
export type RecordAction = "create" | "read" | "update" | "delete" | "act_as";

/**
 * Which records a grant reaches, by their subject, relative to the caller's employee: the caller,
 * people they manage directly, everyone below them in the reporting line, everyone above them in
 * it, or everyone. Neither report scope includes the caller.
 */
export type Scope = "self" | "direct_reports" | "all_reports" | "managers" | "all";

/**
 * Whom a record is about: the id of its subject, an employee today, or "public" for a record about
 * nobody, which every read grant on its object reaches and only grants on `all` write.
 */
export type Subject = string;

/**
 * The records a caller's grants reach for one action: none, all, or the subjects reached, with
 * "public" among them when public records are.
 */
export type RecordScope = "none" | "all" | readonly Subject[];

/** Things done outside any record; modules add theirs, keyed `<module id>.<NAME>`. */
export const OPERATIONS = [
  "MANAGE_WORKSPACE",
  "MANAGE_PERMISSIONS",
  "RESET_WORKSPACE",
  "DEVELOP_MODULES",
  "MANAGE_MODULE_OPTIONS",
  "MANAGE_LABELS",
  "APPROVE_FOR_OTHERS",
  "TURN_MODULES_ON_AND_OFF",
  "employees.MANAGE_TERMS",
  "documents.MANAGE_CATEGORIES",
] as const;

/** A core operation, or a module's, keyed `<module id>.<NAME>`; a misspelt core name still fails to compile. */
export type Operation = (typeof OPERATIONS)[number] | `${string}.${string}`;

/** A list of actions on one object within one scope. */
export interface Grant {
  /** Stable and unique per profile, so stored changes can name a built-in grant. */
  key: string;
  object: PermissionObject;
  actions: readonly RecordAction[];
  scope: Scope;
  /**
   * The fields the listed write actions may change; "*" for every ordinary editable field, but on
   * `self` or `managers` never the reporting line (`managerId`) or the invite address (`email`).
   */
  fields?: readonly string[] | "*";
  /**
   * The sensitive custom fields its actions reach, which "*" never does: read reads them, update
   * writes them; a module grant updating them reads them too.
   */
  sensitiveFields?: readonly string[];
  /**
   * Narrows the grant to records whose registered property holds one of these values; only such a
   * grant reaches a sensitive record.
   */
  onlyRecords?: Readonly<Record<string, readonly string[]>>;
}

/**
 * A grant a module adds to a built-in profile, keyed `<module id>.<name>`. Its `fields` and
 * `sensitiveFields` name the module's own custom fields, never "*".
 */
export interface ModuleGrant extends Grant {
  profile: BuiltInProfile;
}

/** A permission profile a module declares, keyed `<module id>.<NAME>`; its grants name only the module's own objects. */
export interface ModuleProfile {
  /** `<module id>.<NAME>`, `NAME` in capitals; stored for whoever holds it, so it never changes. */
  key: string;
  /** What admins see in the pickers, such as "Dispatcher". */
  label: string;
  /** What the profile is for, shown under its label. */
  description: string;
  /** Its grants, each keyed `<module id>.<name>`, on the module's own objects only. */
  grants: readonly Grant[];
  /**
   * Grants on core objects for this profile's holders. Read only, and only on `bank_account`, or on
   * `employee` naming the module's own sensitive fields in `sensitiveFields`: Broccoli refuses to
   * start on any other object, action, field or onlyRecords. Absent while the module is off.
   */
  coreGrants?: readonly Grant[];
}

/** An operation a module declares, keyed `<module id>.<NAME>`; Admin and Owner hold every one. */
export interface ModuleOperation {
  /** `<module id>.<NAME>`, `NAME` in capitals; stored for whoever holds it, so it never changes. */
  key: string;
  /** What admins see in the editor, such as "Time off settings". */
  label: string;
  /** What the operation allows, shown under its label. */
  description: string;
}

/** What a module's manifest declares about permissions. */
export interface ModulePermissions {
  /** Grants it adds to built-in profiles, by profile, each keyed `<module id>.<name>`. */
  grants?: Partial<Record<BuiltInProfile, readonly Grant[]>>;
  /** The profiles it declares, which admins give beside Admin. */
  profiles?: readonly ModuleProfile[];
  /** The operations it declares, which Admin and Owner hold, each keyed `<module id>.<NAME>`. */
  operations?: readonly ModuleOperation[];
}

export interface ProfileDefinition {
  /** Built into Broccoli: its grants live in code and change with releases. */
  builtIn: boolean;
  grants: readonly Grant[];
  operations: readonly Operation[];
  /** A module profile's name and what it is for, shown where admins give it; built-in profiles have none. */
  label?: string;
  description?: string;
}

/** The union of the profiles a user holds. */
export interface EffectiveProfile {
  grants: readonly Grant[];
  operations: ReadonlySet<Operation>;
}

const ADMIN: ProfileDefinition = {
  builtIn: true,
  grants: [
    {
      key: "employee.manage.all",
      object: "employee",
      actions: ["create", "read", "update", "delete", "act_as"],
      scope: "all",
      fields: "*",
    },
    {
      key: "working_pattern.manage.all",
      object: "working_pattern",
      actions: ["create", "read", "update", "delete"],
      scope: "all",
      fields: "*",
    },
    {
      key: "time_off.manage.all",
      object: "time_off",
      actions: ["create", "read", "update", "delete"],
      scope: "all",
      fields: "*",
    },
    {
      key: "terms.manage.all",
      object: "terms",
      actions: ["create", "read", "update", "delete"],
      scope: "all",
      fields: "*",
    },
    {
      key: "process_run.manage.all",
      object: "process_run",
      actions: ["create", "read", "update", "delete"],
      scope: "all",
      fields: "*",
    },
    {
      key: "document.manage.all",
      object: "document",
      actions: ["create", "read", "update", "delete"],
      scope: "all",
      fields: "*",
    },
    {
      key: "document.manage.sensitive",
      object: "document",
      actions: ["create", "read", "update", "delete"],
      scope: "all",
      fields: "*",
      onlyRecords: {
        category: ["right_to_work", "identity", "fit_notes", "disciplinary"],
      },
    },
    {
      key: "bank_account.manage.all",
      object: "bank_account",
      actions: ["read", "update"],
      scope: "all",
    },
  ],
  operations: [
    "MANAGE_WORKSPACE",
    "MANAGE_PERMISSIONS",
    "MANAGE_MODULE_OPTIONS",
    "MANAGE_LABELS",
    "APPROVE_FOR_OTHERS",
    "TURN_MODULES_ON_AND_OFF",
    "employees.MANAGE_TERMS",
    "documents.MANAGE_CATEGORIES",
  ],
};

/**
 * The built-in profiles, before modules add their grants. `OWNER` holds Admin's grants and operations plus resetting the workspace,
 * by sharing the definition in code, not by a link between profiles: stored edits to the Admin profile will not reach the owner.
 */
export const PERMISSION_PROFILES: Record<BuiltInProfile, ProfileDefinition> = {
  EMPLOYEE: {
    builtIn: true,
    grants: [
      { key: "employee.read.all", object: "employee", actions: ["read"], scope: "all" },
      {
        key: "employee.update.self",
        object: "employee",
        actions: ["update"],
        scope: "self",
        fields: ["firstName", "lastName", "avatar"],
      },
      {
        key: "employee.update.reports",
        object: "employee",
        actions: ["update"],
        scope: "all_reports",
        fields: ["firstName", "lastName", "avatar", "jobTitle"],
      },
      // A manager may use Broccoli as a direct report, never further down.
      {
        key: "employee.act_as.direct_reports",
        object: "employee",
        actions: ["act_as"],
        scope: "direct_reports",
      },
      {
        key: "working_pattern.read.self",
        object: "working_pattern",
        actions: ["read"],
        scope: "self",
      },
      {
        key: "working_pattern.read.reports",
        object: "working_pattern",
        actions: ["read"],
        scope: "all_reports",
      },
      { key: "time_off.read.self", object: "time_off", actions: ["read"], scope: "self" },
      // Their own time off is asked for: write modes turn this grant into a request.
      { key: "time_off.create.self", object: "time_off", actions: ["create"], scope: "self" },
      // Time off narrows it to what they asked for or booked themselves, before it starts.
      { key: "time_off.delete.self", object: "time_off", actions: ["delete"], scope: "self" },
      {
        key: "time_off.read.reports",
        object: "time_off",
        actions: ["read"],
        scope: "all_reports",
      },
      // Policies and Handbook are company categories, so no employee category holds them yet.
      {
        key: "document.read.self",
        object: "document",
        actions: ["read"],
        scope: "self",
        onlyRecords: {
          category: [
            "contract",
            "payslips",
            "fit_notes",
            "certificates",
            "performance_review",
            "other",
            "policies",
            "handbook",
          ],
        },
      },
      {
        key: "document.read.reports",
        object: "document",
        actions: ["read"],
        scope: "all_reports",
        onlyRecords: { category: ["certificates", "performance_review"] },
      },
      {
        key: "bank_account.manage.self",
        object: "bank_account",
        actions: ["read", "update"],
        scope: "self",
      },
    ],
    operations: [],
  },
  ADMIN,
  OWNER: { ...ADMIN, operations: [...ADMIN.operations, "RESET_WORKSPACE", "DEVELOP_MODULES"] },
};

/**
 * A user's profiles, in the order `definitions` lists them: the default, the stored ones `definitions`
 * holds, and `OWNER` for the owner alone.
 */
export function profilesOf(
  stored: readonly PermissionProfile[],
  isOwner: boolean,
  definitions: ProfileDefinitions = PERMISSION_PROFILES,
): PermissionProfile[] {
  const held = new Set<PermissionProfile>([DEFAULT_PROFILE, ...stored]);
  return Object.keys(definitions).filter((profile) =>
    profile === "OWNER" ? isOwner : held.has(profile),
  );
}

/**
 * The profiles to store from the ones an admin sent: each once, without the default; refuses
 * `OWNER` and any profile missing from `definitions`, by default the built-in ones, such as an off
 * module's.
 */
export function parseGivenProfiles(
  profiles: readonly PermissionProfile[],
  definitions: ProfileDefinitions = PERMISSION_PROFILES,
): PermissionProfile[] {
  if (profiles.some((profile) => profile === "OWNER" || !Object.hasOwn(definitions, profile))) {
    throw invalidInput([{ field: "profiles", code: "not_assignable" }]);
  }
  return [...new Set(profiles.filter((profile) => profile !== DEFAULT_PROFILE))];
}
