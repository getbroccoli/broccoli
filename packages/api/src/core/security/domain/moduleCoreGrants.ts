import type { Grant } from "@getbroccoli/sdk/security";

/** The only core objects a module profile may hold a core grant on: reading bank details is all Finance needs. */
export const MODULE_GRANTABLE_CORE_OBJECTS = ["bank_account"] as const;

/** Whether a grant is a module profile's core grant, on an object modules may be granted. */
export function isModuleCoreGrant(grant: Pick<Grant, "object">): boolean {
  return (MODULE_GRANTABLE_CORE_OBJECTS as readonly string[]).includes(grant.object);
}

/** A module profile's grants with the core grants an admin removed left out; its own grants stay. */
export function withoutRemovedCoreGrants(
  grants: readonly Grant[],
  removed: readonly string[],
): Grant[] {
  if (removed.length === 0) return [...grants];
  const dropped = new Set(removed);
  return grants.filter((grant) => !(isModuleCoreGrant(grant) && dropped.has(grant.key)));
}
