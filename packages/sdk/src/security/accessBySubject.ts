import type { Grant, RecordAction, Subject } from "./permissions";
import { isInRecordScope } from "./recordScope";
import type { ScopeResolver } from "./scopeResolver";
import { unionFields, wildcardFields, type WritableFields } from "./writableFields";

/**
 * The fields the grants give each subject for each action, by subject and action; `grantsFor` reads
 * the grants one action uses, and each grant's scope is resolved once for all the subjects.
 */
export async function accessBySubject(
  grantsFor: (action: RecordAction) => readonly Pick<Grant, "scope" | "fields">[],
  subjects: readonly Subject[],
  actions: readonly RecordAction[],
  resolver: ScopeResolver,
): Promise<Map<Subject, Map<RecordAction, WritableFields>>> {
  const access = new Map(
    subjects.map((subject) => [subject, new Map<RecordAction, WritableFields>()]),
  );
  for (const action of actions) {
    // Grants on every record first, so a wildcard among them settles the rest unresolved.
    const ordered = [...grantsFor(action)].sort(
      (left, right) => Number(right.scope === "all") - Number(left.scope === "all"),
    );
    for (const grant of ordered) {
      // A grant adding no field to an action every subject holds changes nothing to resolve.
      const fields = grant.fields === "*" ? wildcardFields(grant.scope) : (grant.fields ?? []);
      const adds = !Array.isArray(fields) || fields.length > 0;
      const holding = [...access.values()];
      if (holding.every((one) => one.get(action) === "*" || (!adds && one.has(action)))) continue;
      const scope = await resolver.resolve([grant.scope], action);
      for (const [subject, held] of access) {
        if (!isInRecordScope(scope, subject)) continue;
        held.set(action, unionFields(held.get(action) ?? [], fields));
      }
    }
  }
  return access;
}
