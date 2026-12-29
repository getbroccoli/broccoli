import { ApplicationError } from "../applicationError";
import {
  type EffectiveProfile,
  type Grant,
  type Operation,
  PERMISSION_PROFILES,
  profilesOf,
  type PermissionObject,
  type RecordAction,
  type RecordScope,
  type Subject,
} from "./permissions";
import { accessBySubject } from "./accessBySubject";
import { onceStillActingAs } from "./actingCheck";
import { NOT_ALLOWED, OPERATION_REFUSALS } from "./operationRefusals";
import { isInRecordScope } from "./recordScope";
import { grantsOf, hasGrantOf, reachValue, sensitiveScopeOf, SYSTEM_GRANT } from "./recordGrants";
import { recordValueScope } from "./recordValueScope";
import { ScopeResolver } from "./scopeResolver";
import type { AgentConnectionOfCall } from "./agentConnectionOfCall";
import type { EmployeeDirectory } from "./employeeDirectory";
import type {
  ProfileDefinitions,
  RecordAccess,
  RecordValue,
  PublicVisitor,
  SecurityContext,
  SignedInUser,
} from "./securityContext";
import { isWritableField, type WritableFields } from "./writableFields";

/**
 * The security context of a user, the setup holder, the owner's external agent, a public visitor or
 * Broccoli itself.
 */
export class PrincipalSecurityContext implements SecurityContext {
  private constructor(
    readonly user: Readonly<SignedInUser> | null,
    readonly isSetupHolder: boolean,
    readonly externalAgentSessionId: string | null = null,
    private readonly directory: EmployeeDirectory | null = null,
    private readonly profiles: ProfileDefinitions = PERMISSION_PROFILES,
    readonly agentConnection: Readonly<AgentConnectionOfCall> | null = null,
    readonly actor: Readonly<SignedInUser> | null = null,
    readonly publicVisitor: Readonly<PublicVisitor> | null = null,
  ) {
    this.subjects = new ScopeResolver(user?.employeeId ?? null, directory);
  }

  private ownersEmployeeId: Promise<string | null> | undefined;
  private effective: EffectiveProfile | undefined;
  private subjects: ScopeResolver;
  /** Set on a context bound by `withDirectory` while acting: the actor's right to act, read once on its line. */
  private stillActing: (() => Promise<void>) | undefined;

  withDirectory(directory: EmployeeDirectory): SecurityContext {
    const bound = new PrincipalSecurityContext(
      this.user,
      this.isSetupHolder,
      this.externalAgentSessionId,
      directory,
      this.profiles,
      this.agentConnection,
      this.actor,
      this.publicVisitor,
    );
    const { actor, user, profiles } = this;
    if (actor) bound.stillActing = onceStillActingAs(directory, actor, profiles, user!.employeeId);
    return bound;
  }

  /**
   * A signed-in user, their connected agent acting as them, or with `actor` the signed-in user
   * acting as another employee; built by `resolveSecurityContext`, the agent's token check and
   * acting as, and by tests with other profiles.
   */
  static user(
    user: SignedInUser,
    directory: EmployeeDirectory,
    options: {
      profiles?: ProfileDefinitions;
      agentConnection?: AgentConnectionOfCall | null;
      actor?: SignedInUser | null;
    } = {},
  ): SecurityContext {
    const { profiles, agentConnection = null, actor = null } = options;
    return new PrincipalSecurityContext(
      { ...user },
      false,
      null,
      directory,
      profiles,
      agentConnection,
      actor && { ...actor },
    );
  }

  /** The newly created owner, before setup adds or links any employees. */
  static setupOwner({ id, email }: { id: string; email: string }): SecurityContext {
    return new PrincipalSecurityContext(
      {
        userId: id,
        email,
        isOwner: true,
        permissionProfiles: profilesOf([], true),
        employeeId: null,
      },
      false,
    );
  }

  /** The browser holding setup; built by `resolveSecurityContext`. */
  static setupHolder(): SecurityContext {
    return new PrincipalSecurityContext(null, true);
  }

  /** The owner's external agent during setup, by its session; built by the agent routes. */
  static setupExternalAgent(sessionId: string): SecurityContext {
    return new PrincipalSecurityContext(null, false, sessionId);
  }

  /** A public process's visitor, by the id the server derived from their secret; built by the public routes. */
  static publicVisitor(visitor: PublicVisitor): SecurityContext {
    return new PrincipalSecurityContext(null, false, null, null, undefined, null, null, visitor);
  }

  /** Broccoli acting on its own: setup, sign-in, init and event handlers. */
  static system(): SecurityContext {
    return new PrincipalSecurityContext(null, false);
  }

  get isSystem(): boolean {
    const principal = this.user ?? this.externalAgentSessionId ?? this.publicVisitor;
    return principal === null && !this.isSetupHolder;
  }

  can(operation: Operation): boolean {
    return this.isSystem || this.profile()?.operations.has(operation) === true;
  }

  require(operation: Operation): void {
    if (!this.can(operation)) {
      throw new ApplicationError("FORBIDDEN", OPERATION_REFUSALS[operation] ?? NOT_ALLOWED);
    }
  }

  requireSystem(): void {
    if (!this.isSystem) {
      throw new ApplicationError("FORBIDDEN", "Only Broccoli can do this.");
    }
  }

  requireOwnIdentity(): void {
    if (this.actor) {
      throw new ApplicationError("FORBIDDEN", "Stop acting as someone else to do this.");
    }
  }

  requireSetupAccess(operation: Operation): void {
    if (!this.isSetupHolder) {
      this.require(operation);
    }
  }

  requireSetupExternalAgent(): string {
    if (this.externalAgentSessionId === null) {
      throw new ApplicationError("FORBIDDEN", "Only your agent can do this.");
    }
    return this.externalAgentSessionId;
  }

  requireEveryRecord(object: PermissionObject, action: RecordAction): void {
    if (!this.isSystem && !this.grants(object, action).some(({ scope }) => scope === "all")) {
      throw new ApplicationError("FORBIDDEN", NOT_ALLOWED);
    }
  }

  async recordScope(object: PermissionObject, action: RecordAction): Promise<RecordScope> {
    if (this.isSystem) return "all";
    await this.stillActing?.();
    return this.subjects.resolve(
      this.grants(object, action).map(({ scope }) => scope),
      action,
    );
  }

  hasGrant(object: PermissionObject, action: RecordAction): boolean {
    return hasGrantOf(
      this.profile()?.grants ?? [],
      object,
      action,
      this.isSystem,
      this.actor !== null,
    );
  }

  async recordValueScope(
    object: PermissionObject,
    action: RecordAction,
    record: RecordValue,
  ): Promise<RecordScope> {
    if (this.isSystem) return "all";
    await this.stillActing?.();
    return recordValueScope(
      this.profile()?.grants ?? [],
      this.subjects,
      object,
      action,
      reachValue(this.user, this.actor, record),
      this.actor !== null,
    );
  }

  async requireInScope(
    object: PermissionObject,
    action: RecordAction,
    subject: Subject,
    record?: RecordValue,
  ): Promise<void> {
    const access = (await this.actionsOnEach(object, [subject], [action], record)).get(subject)!;
    if (!access.has(action)) {
      throw new ApplicationError("FORBIDDEN", NOT_ALLOWED);
    }
    if (action === "delete" && (await this.isOwnersEmployee(object, subject))) {
      throw new ApplicationError("FORBIDDEN", "The owner cannot be deleted.");
    }
  }

  async requireWrite(
    object: PermissionObject,
    subjects: readonly Subject[],
    fields: readonly string[],
    options: Parameters<SecurityContext["requireWrite"]>[3] = {},
  ): Promise<void> {
    const { sensitiveFields = [], directory, record } = options;
    if (directory) {
      const bound = this.withDirectory(directory);
      await bound.requireWrite(object, subjects, fields, { sensitiveFields, record });
      // Later reads in the request, such as the write's answer, must not use the line read before.
      this.subjects = new ScopeResolver(this.user?.employeeId ?? null, this.directory);
      return;
    }
    const access = await this.actionsOnEach(object, subjects, ["update"], record);
    const writables = [...access.values()].map((actions) => actions.get("update"));
    if (writables.some((writable) => !writable)) {
      throw new ApplicationError("FORBIDDEN", NOT_ALLOWED);
    }
    const refused: string[] = [];
    for (const field of fields) {
      // "*" never reaches a sensitive field: only update grants naming it, on every subject.
      const named = sensitiveFields.includes(field)
        ? await this.sensitiveFieldScope(object, "update", field, record)
        : null;
      const writable = named
        ? subjects.every((subject) => isInRecordScope(named, subject))
        : writables.every((fields) => isWritableField(fields!, field));
      if (!writable) refused.push(field);
    }
    if (refused.length > 0) {
      throw new ApplicationError(
        "FORBIDDEN",
        "You cannot change some of these fields.",
        refused.map((field) => ({ field, code: "not_allowed" })),
      );
    }
  }

  async recordAccess(
    object: PermissionObject,
    subjects: readonly Subject[],
    record?: RecordValue,
  ): Promise<Map<Subject, RecordAccess>> {
    const access = await this.actionsOnEach(object, subjects, ["update", "delete"], record);
    const records = new Map<Subject, RecordAccess>();
    for (const [subject, actions] of access) {
      records.set(subject, {
        canUpdate: actions.has("update"),
        // Deleting someone also deletes how they sign in, which acting as someone never does.
        canDelete:
          actions.has("delete") &&
          !(object === "employee" && this.actor) &&
          !(await this.isOwnersEmployee(object, subject)),
        writableFields: actions.get("update") ?? [],
      });
    }
    return records;
  }

  /** The union of the user's profiles; null for anyone without a user. */
  private profile(): EffectiveProfile | null {
    if (!this.user) return null;
    this.effective ??= {
      grants: this.user.permissionProfiles.flatMap((name) => this.profiles[name]?.grants ?? []),
      operations: new Set(
        this.user.permissionProfiles.flatMap((name) => this.profiles[name]?.operations ?? []),
      ),
    };
    return this.effective;
  }

  private grants(
    object: PermissionObject,
    action: RecordAction,
    record?: RecordValue,
  ): readonly Grant[] {
    return grantsOf(this.profile()?.grants ?? [], object, action, this.user, this.actor, record);
  }

  async sensitiveFieldScope(
    object: PermissionObject,
    action: RecordAction,
    fieldId: string,
    record?: RecordValue,
  ): Promise<RecordScope> {
    await this.stillActing?.();
    return sensitiveScopeOf(
      this.profile()?.grants ?? [],
      this.subjects,
      object,
      action,
      fieldId,
      record,
      this.user,
      this.actor,
      this.isSystem,
    );
  }

  /** The fields each subject may change for these actions, by subject and action; one scope read per grant. */
  private async actionsOnEach(
    object: PermissionObject,
    subjects: readonly Subject[],
    actions: readonly RecordAction[],
    record?: RecordValue,
  ): Promise<Map<Subject, Map<RecordAction, WritableFields>>> {
    await this.stillActing?.();
    const grantsFor = (action: RecordAction) =>
      this.isSystem ? SYSTEM_GRANT : this.grants(object, action, record);
    return accessBySubject(grantsFor, subjects, actions, this.subjects);
  }

  /** Whether the record is the owner's employee, which nobody deletes. */
  private async isOwnersEmployee(object: PermissionObject, subject: Subject): Promise<boolean> {
    if (object !== "employee") return false;
    // Read once per context, which lives for one request.
    this.ownersEmployeeId ??= this.directory?.ownersEmployeeId() ?? Promise.resolve(null);
    return (await this.ownersEmployeeId) === subject;
  }
}
