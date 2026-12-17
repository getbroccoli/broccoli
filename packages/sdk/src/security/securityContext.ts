import type {
  BuiltInProfile,
  Operation,
  PermissionObject,
  PermissionProfile,
  ProfileDefinition,
  RecordAction,
  RecordScope,
  Subject,
} from "./permissions";
import type { AgentConnectionOfCall } from "./agentConnectionOfCall";
import type { EmployeeDirectory } from "./employeeDirectory";
import type { WritableFields } from "./writableFields";

/**
 * Who is calling application code, and what they may do. Every business function
 * in `app` takes it first, as `ctx`. A hand-written interface, unlike our other
 * code, so tests can implement it (`TestSecurityContext`).
 */
export interface SecurityContext {
  /**
   * The effective signed-in user; null for work Broccoli does on its own and for the
   * setup holder. A request without either session has no security context at all. While acting
   * as another employee, it holds that employee's rights under the signed-in user's id.
   */
  readonly user: Readonly<SignedInUser> | null;

  /** The signed-in user with their own rights while they act as another employee; null otherwise. */
  readonly actor: Readonly<SignedInUser> | null;

  /** Whether Broccoli acts on its own; then `user` is null. */
  readonly isSystem: boolean;

  /** Whether the browser holding setup calls, before the owner exists; then `user` is null. */
  readonly isSetupHolder: boolean;

  /** The session of the owner's own coding agent that calls, during setup; null for anyone else. */
  readonly externalAgentSessionId: string | null;

  /** The person's connected agent this call comes through, with its token's scopes; null otherwise. */
  readonly agentConnection: Readonly<AgentConnectionOfCall> | null;

  /** The visitor of one public process, who reads no records and holds no operation; null for anyone else. */
  readonly publicVisitor: Readonly<PublicVisitor> | null;

  /**
   * The same caller with every record check reading the reporting line through `directory`, such
   * as one bound to the transaction holding a record lock; `Records.securityForWrite` builds it.
   * While acting as someone, each of its record checks first refuses unless the actor may still act
   * as that employee on this line. Rights stay the acted-as employee's.
   */
  withDirectory?(directory: EmployeeDirectory): SecurityContext;

  /** Whether the caller holds the operation; system always does. */
  can(operation: Operation): boolean;

  /** Refuses with FORBIDDEN, naming who may do it, unless the caller holds the operation. */
  require(operation: Operation): void;

  /** Broccoli's own work, which no user starts; refuses everyone else with FORBIDDEN. */
  requireSystem(): void;

  /**
   * Refuses with FORBIDDEN while acting as another employee: credentials, permissions and whom
   * one acts as stay the signed-in user's own business.
   */
  requireOwnIdentity(): void;

  /** Setup work: the setup holder, or whoever holds the operation; refuses others with FORBIDDEN. */
  requireSetupAccess(operation: Operation): void;

  /** The external agent's own work: its session id; refuses everyone else with FORBIDDEN. */
  requireSetupExternalAgent(): string;

  /**
   * Refuses with FORBIDDEN unless the caller's grants reach every record of the object for the
   * action: creating a record tied to nobody yet, and ids that name no record.
   */
  requireEveryRecord(object: PermissionObject, action: RecordAction): void;

  /**
   * The records the caller's grants reach for the action, by subject, to filter reads before
   * paging; read once per context for each object and action. Never refuses: see `RecordScope`.
   */
  recordScope(object: PermissionObject, action: RecordAction): Promise<RecordScope>;

  /**
   * Whether the caller holds any grant on the object for the action, including a grant narrowed by
   * `onlyRecords`; a malformed stored narrowing holds none, and neither does a narrowed `self` grant
   * while someone acts as its holder. Never refuses.
   */
  hasGrant(object: PermissionObject, action: RecordAction): boolean;

  /**
   * The records whose sensitive custom field the caller's grants naming it reach for the action,
   * read once per context like `recordScope`; "*" never reaches one, nor a `self` grant while
   * someone acts as the caller.
   */
  sensitiveFieldScope(
    object: PermissionObject,
    action: RecordAction,
    fieldId: string,
    record?: RecordValue,
  ): Promise<RecordScope>;

  /**
   * The subjects whose records with this registered property value the caller's grants reach for the
   * action; a grant narrowed by `onlyRecords` reaches only the values it names.
   */
  recordValueScope(
    object: PermissionObject,
    action: RecordAction,
    record: RecordValue,
  ): Promise<RecordScope>;

  /**
   * Refuses with FORBIDDEN unless the record of this subject is in scope for the action. Pass the
   * stored `RecordValue` for a type with a property, including an unnamed value for NULL or
   * unregistered data. Omit `record` for a type without a property.
   */
  requireInScope(
    object: PermissionObject,
    action: RecordAction,
    subject: Subject,
    record?: RecordValue,
  ): Promise<void>;

  /**
   * Refuses with FORBIDDEN an update of these subjects' records when one is out of scope, or one
   * that sends a field the caller may not change, naming each such field; one reporting-line read.
   * The sent fields among `sensitiveFields` need update grants naming them in their own
   * `sensitiveFields` that together reach every subject, as `sensitiveFieldScope` says; "*" never
   * does. The caller classifies: a sensitive field left out of `sensitiveFields` counts as ordinary,
   * so pass every sensitive field the record type has. A `directory` reads the reporting line
   * afresh, such as inside a transaction after a lock: while acting, the actor must still be able
   * to act as the employee on it, and the context's later reads resolve the reporting line again.
   * For a type with a property, pass its stored `RecordValue`, including an unnamed value for NULL
   * or unregistered data. Omit `record` for a type without a property.
   */
  requireWrite(
    object: PermissionObject,
    subjects: readonly Subject[],
    fields: readonly string[],
    options?: {
      sensitiveFields?: readonly string[];
      directory?: EmployeeDirectory;
      record?: RecordValue;
    },
  ): Promise<void>;

  /**
   * What the caller may do to the record of each subject, fixed rules applied, by subject; one
   * reporting-line read for them all. Pass its stored `RecordValue` for a type with a property;
   * use an unnamed value for NULL or unregistered data.
   */
  recordAccess(
    object: PermissionObject,
    subjects: readonly Subject[],
    record?: RecordValue,
  ): Promise<Map<Subject, RecordAccess>>;
}

/** What the caller may do to one record. */
export interface RecordAccess {
  canUpdate: boolean;
  canDelete: boolean;
  /** Every ordinary editable field, or the fields it lets one change; empty unless `canUpdate`. */
  writableFields: WritableFields;
}

/** One registered property of a record, which grants narrow their reach by. */
export interface RecordValue {
  /** The registered property's id, such as a document's `category`. */
  property: string;
  /** Its value on the record, such as a category key. */
  value: string;
  /** Whether the record is sensitive, which only a grant naming its value reaches. */
  sensitive: boolean;
  /** True when no registered value names it, such as a gone record or an unknown stored value; no grant reaches it. */
  unregistered?: boolean;
}

/**
 * Someone who opened a public process's link without signing in: they may give results only to
 * that process's runs they started.
 */
export interface PublicVisitor {
  /** Derived from the secret the server gave the visitor's browser, so nobody else can claim it. */
  visitorId: string;
  /** The process whose link they opened: `<moduleId>/<processKey>`. */
  processId: string;
}

/** A signed-in user as application code sees them. */
export interface SignedInUser {
  userId: string;
  /** Sign-in email, lowercased, for display; never used for authorization. */
  email: string;
  isOwner: boolean;
  /** `EMPLOYEE` first, then the stored profiles, and `OWNER` for the owner (`profilesOf`). */
  permissionProfiles: readonly PermissionProfile[];
  /** The employee linked to this user; null without one. */
  employeeId: string | null;
}

/** Every loaded profile's definition by profile: the built-in ones, then module profiles in load order. */
export type ProfileDefinitions = Record<BuiltInProfile, ProfileDefinition> &
  Readonly<Partial<Record<PermissionProfile, ProfileDefinition>>>;
