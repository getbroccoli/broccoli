import type {
  PermissionObject,
  RecordAction,
  RecordValue,
  SecurityContext,
  Subject,
} from "@getbroccoli/sdk/security";
import { ApplicationError } from "@getbroccoli/sdk";
import type { WriteMode } from "@getbroccoli/sdk/records";

/** How the caller may write records: straight away, only by asking for approval, or not at all. */
export interface WriteModeService {
  /**
   * The write mode of each subject's record, by subject; one reporting-line read for them all. A
   * record out of the caller's scope for the action is refused. In scope, someone else's record is
   * written straight away; your own one is asked for, unless your grants for the action reach
   * everyone, as an admin's do. It reads grant scopes only: a write's own fixed rules, such as
   * never deleting the owner's employee, stay with its use case.
   */
  writeModes: (
    ctx: SecurityContext,
    object: PermissionObject,
    action: RecordAction,
    subjects: readonly Subject[],
    record?: RecordValue,
  ) => Promise<Map<Subject, WriteMode>>;
  /**
   * Refuses with FORBIDDEN creating a record of the subject when it is refused, else says whether
   * it is created straight away or asked for; the feature decides what a request may still book.
   * Only the create check: other writes keep their own.
   */
  requireCreate: (
    ctx: SecurityContext,
    object: PermissionObject,
    subject: Subject,
    record?: RecordValue,
  ) => Promise<Exclude<WriteMode, "refused">>;
}

export function createWriteModeService(): WriteModeService {
  const service: WriteModeService = {
    writeModes: async (ctx, object, action, subjects, record) => {
      const scope = record
        ? await ctx.recordValueScope(object, action, record)
        : await ctx.recordScope(object, action);
      const reached = typeof scope === "string" ? null : new Set(scope);
      const own = ctx.user?.employeeId;
      return new Map(
        subjects.map((subject): [Subject, WriteMode] => {
          const inScope = scope === "all" || reached?.has(subject) === true;
          if (!inScope) return [subject, "refused"];
          return [subject, subject === own && scope !== "all" ? "request" : "direct"];
        }),
      );
    },
    requireCreate: async (ctx, object, subject, record) => {
      const modes = await service.writeModes(ctx, object, "create", [subject], record);
      const mode = modes.get(subject)!;
      if (mode === "refused") {
        throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
      }
      return mode;
    },
  };
  return service;
}
