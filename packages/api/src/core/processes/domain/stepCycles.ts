/** The steps that wait, directly or through others, for themselves, in definition order. */
export function stepsOnCycle(
  steps: readonly { key: string; after: readonly { step: string }[] }[],
): string[] {
  const afterOf = new Map(steps.map(({ key, after }) => [key, after.map(({ step }) => step)]));
  return steps.flatMap(({ key }) => (waitedForBy(afterOf, key).has(key) ? [key] : []));
}

/** Every step `key` waits for, directly or through the steps it waits for. */
function waitedForBy(afterOf: ReadonlyMap<string, readonly string[]>, key: string): Set<string> {
  const reached = new Set<string>();
  const toVisit = [...(afterOf.get(key) ?? [])];
  while (toVisit.length > 0) {
    const next = toVisit.pop()!;
    if (reached.has(next)) continue;
    reached.add(next);
    toVisit.push(...(afterOf.get(next) ?? []));
  }
  return reached;
}
