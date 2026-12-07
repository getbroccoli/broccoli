/** A person as the chart reads them: the name it orders by and the reporting line. */
export type OrgPerson = {
  id: string;
  firstName: string;
  lastName: string;
  managerId: string | null;
};

/** The readable reporting lines: each person once, with roots in name order and reports by manager. */
export type OrgTree = {
  people: Map<string, OrgPerson>;
  rootIds: string[];
  childIds: Map<string, string[]>;
};

/**
 * The chart's tree. A person with no manager, a manager outside the list or a manager in a broken
 * loop is a root. Roots and direct reports are in case-insensitive name order.
 */
export function buildOrgTree(people: readonly OrgPerson[]): OrgTree {
  const unique = uniquePeople(people);
  const managerIds = reportingLines(unique);
  return treeFrom(unique, managerIds);
}

/** The roots the chart opens with: the people with no readable manager above them. */
export function initialOpenIds(tree: OrgTree): Set<string> {
  return new Set(tree.rootIds);
}

/** Adds or removes a person from the open set, leaving the previous set unchanged. */
export function toggleOpen(openIds: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(openIds);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

/** The people the chart shows now, depth first from the roots, following only open branches. */
export function visibleIds(tree: OrgTree, openIds: ReadonlySet<string>): string[] {
  const shown: string[] = [];
  appendVisible(tree, openIds, tree.rootIds, shown);
  return shown;
}

/** Keeps the first person for each id, so a repeated record never counts twice. */
function uniquePeople(people: readonly OrgPerson[]): Map<string, OrgPerson> {
  const unique = new Map<string, OrgPerson>();
  for (const person of people) {
    if (!unique.has(person.id)) {
      unique.set(person.id, person);
    }
  }
  return unique;
}

/**
 * Each person's readable manager, with one link broken per loop so the loop becomes a tree. The
 * first name in the ring becomes its root, whatever order the records arrived in.
 */
function reportingLines(people: Map<string, OrgPerson>): Map<string, string | null> {
  const managerIds = new Map<string, string | null>();
  for (const [id, person] of people) {
    const managerId = person.managerId;
    managerIds.set(
      id,
      managerId !== null && managerId !== id && people.has(managerId) ? managerId : null,
    );
  }
  breakLoops(people, managerIds);
  return managerIds;
}

function breakLoops(people: Map<string, OrgPerson>, managerIds: Map<string, string | null>): void {
  const settled = new Set<string>();
  for (const id of [...people.keys()].sort()) {
    if (settled.has(id)) {
      continue;
    }
    const path: string[] = [];
    const pathIndexes = new Map<string, number>();
    let current: string | null = id;
    while (current !== null && !settled.has(current) && !pathIndexes.has(current)) {
      pathIndexes.set(current, path.length);
      path.push(current);
      current = managerIds.get(current) ?? null;
    }
    if (current !== null && pathIndexes.has(current)) {
      const ring = path.slice(pathIndexes.get(current) ?? 0);
      managerIds.set(firstByName(ring, people), null);
    }
    for (const visited of path) {
      settled.add(visited);
    }
  }
}

function firstByName(ids: readonly string[], people: Map<string, OrgPerson>): string {
  return [...ids].sort((a, b) => comparePeople(people.get(a)!, people.get(b)!))[0]!;
}

function treeFrom(people: Map<string, OrgPerson>, managerIds: Map<string, string | null>): OrgTree {
  const ordered = [...people.values()].sort(comparePeople);
  const childIds = new Map<string, string[]>();
  const rootIds: string[] = [];
  for (const { id } of ordered) {
    const managerId = managerIds.get(id) ?? null;
    if (managerId === null) {
      rootIds.push(id);
      continue;
    }
    const reports = childIds.get(managerId) ?? [];
    reports.push(id);
    childIds.set(managerId, reports);
  }
  return { people, rootIds, childIds };
}

function comparePeople(a: OrgPerson, b: OrgPerson): number {
  return (
    `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, undefined, {
      sensitivity: "base",
    }) || a.id.localeCompare(b.id)
  );
}

function appendVisible(
  tree: OrgTree,
  openIds: ReadonlySet<string>,
  ids: readonly string[],
  shown: string[],
): void {
  for (const id of ids) {
    shown.push(id);
    if (openIds.has(id)) {
      appendVisible(tree, openIds, tree.childIds.get(id) ?? [], shown);
    }
  }
}
