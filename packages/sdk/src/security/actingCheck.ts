import { ApplicationError } from "../applicationError";
import type { EmployeeDirectory } from "./employeeDirectory";
import type { ProfileDefinitions, SignedInUser } from "./securityContext";
import { isInRecordScope } from "./recordScope";
import { ScopeResolver } from "./scopeResolver";

/** Refuses unless `actor` may still act as `employeeId` on the reporting line `directory` reads. */
export async function requireStillActingAs(
  directory: EmployeeDirectory,
  actor: SignedInUser,
  profiles: ProfileDefinitions,
  employeeId: string | null,
): Promise<void> {
  const scopes = actor.permissionProfiles.flatMap((name) =>
    (profiles[name]?.grants ?? []).flatMap((grant) =>
      grant.object === "employee" && grant.actions.includes("act_as") ? [grant.scope] : [],
    ),
  );
  const resolver = new ScopeResolver(actor.employeeId, directory);
  const scope = await resolver.resolve(scopes, "act_as");
  if (!isInRecordScope(scope, employeeId!)) {
    throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
  }
}

/** `requireStillActingAs` read once, on the first call, for checks that each need it. */
export function onceStillActingAs(
  ...args: Parameters<typeof requireStillActingAs>
): () => Promise<void> {
  let check: Promise<void> | undefined;
  return () => (check ??= requireStillActingAs(...args));
}
