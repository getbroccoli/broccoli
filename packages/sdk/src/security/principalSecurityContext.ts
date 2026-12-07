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
import { isInRecordScope } from "./recordScope";
import { ScopeResolver } from "./scopeResolver";
import type { AgentConnectionOfCall } from "./agentConnectionOfCall";
import type { EmployeeDirectory } from "./employeeDirectory";
import type {
  ProfileDefinitions,
  RecordAccess,
  PublicVisitor,
  SecurityContext,
  SignedInUser,
} from "./securityContext";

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
      throw new ApplicationError("FORBIDDEN", OPERATION_REFUSALS[operation]);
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

  recordScope(object: PermissionObject, action: RecordAction): Promise<RecordScope> {
    if (this.isSystem) return Promise.resolve("all");
    return this.subjects.resolve(
      this.grants(object, action).map(({ scope }) => scope),
      action,
    );
  }

  sensitiveFieldScope(
    object: PermissionObject,
    action: RecordAction,
    fieldId: string,
  ): Promise<RecordScope> {
    return this.namedScope(this.subjects, object, action, fieldId);
  }

  async requireInScope(
    object: PermissionObject,
    action: RecordAction,
    subject: Subject,
  ): Promise<void> {
    const access = await this.actionsOn(object, subject, [action]);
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
    {
      sensitiveFields = [],
      directory,
    }: { sensitiveFields?: readonly string[]; directory?: EmployeeDirectory } = {},
  ): Promise<void> {
    const resolver = directory
      ? new ScopeResolver(this.user?.employeeId ?? null, directory)
      : this.subjects;
    if (directory && this.actor) await this.requireStillActing(directory);
    const access = await this.actionsOnEach(object, subjects, ["update"], resolver);
    const writables = [...access.values()].map((actions) => actions.get("update"));
    if (writables.some((writable) => !writable)) {
      throw new ApplicationError("FORBIDDEN", NOT_ALLOWED);
    }
    const refused: string[] = [];
    for (const field of fields) {
      // "*" never reaches a sensitive field: only update grants naming it, on every subject.
      const named = sensitiveFields.includes(field)
        ? await this.namedScope(resolver, object, "update", field)
        : null;
      const writable = named
        ? subjects.every((subject) => isInRecordScope(named, subject))
        : writables.every((fields) => fields === "*" || fields!.includes(field));
      if (!writable) refused.push(field);
    }
    if (refused.length > 0) {
      throw new ApplicationError(
        "FORBIDDEN",
        "You cannot change some of these fields.",
        refused.map((field) => ({ field, code: "not_allowed" })),
      );
    }
    // Later reads in the request, such as the write's answer, must not use the line read before.
    if (directory) this.subjects = new ScopeResolver(this.user?.employeeId ?? null, this.directory);
  }

  /** Refuses unless the actor may still act as the employee on the reporting line `directory` reads. */
  private async requireStillActing(directory: EmployeeDirectory): Promise<void> {
    const actor = this.actor!;
    const scopes = actor.permissionProfiles.flatMap((name) =>
      (this.profiles[name]?.grants ?? []).flatMap((grant) =>
        grant.object === "employee" && grant.actions.includes("act_as") ? [grant.scope] : [],
      ),
    );
    const resolver = new ScopeResolver(actor.employeeId, directory);
    const scope = await resolver.resolve(scopes, "act_as");
    if (!isInRecordScope(scope, this.user!.employeeId!)) {
      throw new ApplicationError("FORBIDDEN", NOT_ALLOWED);
    }
  }

  async recordAccess(
    object: PermissionObject,
    subjects: readonly Subject[],
  ): Promise<Map<Subject, RecordAccess>> {
    const access = await this.actionsOnEach(object, subjects, ["update", "delete"]);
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

  private grants(object: PermissionObject, action: RecordAction): readonly Grant[] {
    return (this.profile()?.grants ?? []).filter(
      (grant) => grant.object === object && grant.actions.includes(action),
    );
  }

  /** The actions among `actions` the caller holds on the subject, each with the fields it may write. */
  private async actionsOn(
    object: PermissionObject,
    subject: Subject,
    actions: readonly RecordAction[],
  ): Promise<Map<RecordAction, "*" | readonly string[]>> {
    return (await this.actionsOnEach(object, [subject], actions)).get(subject)!;
  }

  /** The subjects whose sensitive field the grants naming it reach, as `sensitiveFieldScope` says. */
  private namedScope(
    resolver: ScopeResolver,
    object: PermissionObject,
    action: RecordAction,
    fieldId: string,
  ): Promise<RecordScope> {
    if (this.isSystem) return Promise.resolve("all");
    return resolver.resolve(
      this.grants(object, action).flatMap(({ scope, sensitiveFields }) =>
        // Acting as someone uses their grants, never their own sensitive values.
        sensitiveFields?.includes(fieldId) && !(scope === "self" && this.actor) ? [scope] : [],
      ),
      action,
    );
  }

  /** `actionsOn` for each subject, by subject; each grant's scope is resolved once for them all. */
  private async actionsOnEach(
    object: PermissionObject,
    subjects: readonly Subject[],
    actions: readonly RecordAction[],
    resolver = this.subjects,
  ): Promise<Map<Subject, Map<RecordAction, "*" | readonly string[]>>> {
    const access = new Map(
      subjects.map((subject) => [subject, new Map<RecordAction, "*" | readonly string[]>()]),
    );
    for (const action of actions) {
      const grants: readonly Pick<Grant, "scope" | "fields">[] = this.isSystem
        ? [{ scope: "all", fields: "*" }]
        : this.grants(object, action);
      // Grants on every record first, so a wildcard among them settles the rest unresolved.
      const ordered = [...grants].sort(
        (a, b) => Number(b.scope === "all") - Number(a.scope === "all"),
      );
      for (const grant of ordered) {
        // A grant adding no field to an action every subject holds changes nothing to resolve.
        const adds = grant.fields !== undefined && grant.fields.length > 0;
        const holding = [...access.values()];
        if (holding.every((one) => one.get(action) === "*" || (!adds && one.has(action)))) continue;
        const scope = await resolver.resolve([grant.scope], action);
        for (const [subject, held] of access) {
          if (!isInRecordScope(scope, subject)) continue;
          const before = held.get(action) ?? [];
          const fields = grant.fields ?? [];
          held.set(
            action,
            before === "*" || fields === "*" ? "*" : [...new Set([...before, ...fields])],
          );
        }
      }
    }
    return access;
  }

  /** Whether the record is the owner's employee, which nobody deletes. */
  private async isOwnersEmployee(object: PermissionObject, subject: Subject): Promise<boolean> {
    if (object !== "employee") return false;
    // Read once per context, which lives for one request.
    this.ownersEmployeeId ??= this.directory?.ownersEmployeeId() ?? Promise.resolve(null);
    return (await this.ownersEmployeeId) === subject;
  }
}

const OPERATION_REFUSALS: Record<Operation, string> = {
  MANAGE_WORKSPACE: "Only admins can do this.",
  MANAGE_PERMISSIONS: "Only admins can do this.",
  RESET_WORKSPACE: "Only the owner can do this.",
  DEVELOP_MODULES: "Only the owner can develop modules.",
};

const NOT_ALLOWED = "You are not allowed to do this.";
