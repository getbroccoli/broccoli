import type { RecordAction, RecordScope, Scope, Subject } from "./permissions";
import type { EmployeeDirectory } from "./employeeDirectory";

/**
 * The subjects scopes reach for one caller, relative to their employee, each combination resolved
 * once and their reporting line read at most once, for the life of a security context. Every object
 * has employee subjects today: an object about another kind resolves its scopes here.
 */
export class ScopeResolver {
  private readonly scopes = new Map<string, Promise<RecordScope>>();
  private reports: Promise<{ id: string; depth: number }[]> | undefined;
  private managers: Promise<Map<string, string[]>> | undefined;

  constructor(
    private readonly employeeId: string | null,
    private readonly directory: EmployeeDirectory | null,
  ) {}

  /** The subjects these scopes reach together for the action. */
  resolve(scopes: readonly Scope[], action: RecordAction): Promise<RecordScope> {
    const held = new Set(scopes);
    const key = `${action === "read"}:${[...held].sort().join()}`;
    let resolved = this.scopes.get(key);
    if (!resolved) {
      resolved = this.reachedBy(held, action);
      this.scopes.set(key, resolved);
    }
    return resolved;
  }

  private async reachedBy(scopes: ReadonlySet<Scope>, action: RecordAction): Promise<RecordScope> {
    if (scopes.has("all")) return "all";
    if (scopes.size === 0) return "none";
    // Public records: every read grant reaches them, only grants on `all` write them.
    const reached = new Set<Subject>(action === "read" ? ["public"] : []);
    const employeeId = this.employeeId;
    if (!employeeId) return [...reached];
    if (scopes.has("self")) reached.add(employeeId);
    if (scopes.has("direct_reports") || scopes.has("all_reports")) {
      this.reports ??= this.directory!.reportsBelow(employeeId);
      for (const { id, depth } of await this.reports) {
        if (depth === 1 || scopes.has("all_reports")) reached.add(id);
      }
    }
    if (scopes.has("managers")) {
      this.managers ??= this.directory!.managersAbove([employeeId]);
      for (const id of (await this.managers).get(employeeId) ?? []) reached.add(id);
    }
    return [...reached];
  }
}
