import { expect, it } from "vitest";

import {
  buildOrgTree,
  initialOpenIds,
  sameTeamsOpen,
  toggleOpen,
  visibleIds,
  type OrgPerson,
} from "./orgChartTree";

it("orders people with no manager or a missing manager as roots by name", () => {
  const people = [
    person("missing-manager", "Zoe", "Reed", "missing"),
    person("report", "Ben", "Reed", "no-manager"),
    person("no-manager", "ada", "Stone", null),
  ];

  const tree = buildOrgTree(people);

  expect(tree.rootIds).toEqual(["no-manager", "missing-manager"]);
});

it("orders siblings by full name with id as a tie-break", () => {
  const people = [
    person("manager", "Morgan", "Reed", null),
    person("a", "Avery", "Stone", "manager"),
    person("c", "Avery", "Reed", "manager"),
    person("b", "avery", "reed", "manager"),
  ];

  const tree = buildOrgTree(people);

  expect(tree.childIds.get("manager")).toEqual(["b", "c", "a"]);
});

it("keeps the first person when an id is repeated", () => {
  const manager = person("manager", "Morgan", "Reed", null);
  const first = person("report", "Avery", "Stone", "manager");
  const repeated = person("report", "Taylor", "Stone", null);

  const tree = buildOrgTree([manager, first, repeated]);

  expect(tree.people).toEqual(
    new Map([
      [manager.id, manager],
      [first.id, first],
    ]),
  );
  expect(tree.rootIds).toEqual([manager.id]);
  expect(tree.childIds.get(manager.id)).toEqual([first.id]);
});

it("counts only direct reports for a manager", () => {
  const people = [
    person("root", "Morgan", "Reed", null),
    person("manager", "Avery", "Stone", "root"),
    person("report", "Taylor", "Stone", "manager"),
  ];

  const tree = buildOrgTree(people);

  expect(tree.childIds.get("root")?.length ?? 0).toBe(1);
});

it("breaks a loop at the first name in the ring and shows each person once", () => {
  const people = [
    person("ring-1", "Cam", "Reed", "ring-3"),
    person("ring-2", "Ben", "Stone", "ring-1"),
    person("ring-3", "Ada", "Stone", "ring-2"),
    person("report", "Aaron", "Reed", "ring-2"),
  ];

  const tree = buildOrgTree(people);
  const shown = visibleIds(tree, new Set(people.map(({ id }) => id)));

  expect(tree.rootIds).toEqual(["ring-3"]);
  expect(shown).toEqual(["ring-3", "ring-1", "ring-2", "report"]);
});

it("makes a self-managed person a root", () => {
  const tree = buildOrgTree([person("ada", "Ada", "Stone", "ada")]);

  expect(tree.rootIds).toEqual(["ada"]);
  expect(visibleIds(tree, initialOpenIds(tree))).toEqual(["ada"]);
});

it("initially shows only roots and their direct reports in depth-first order", () => {
  const tree = buildOrgTree([
    person("taylor", "Taylor", "Reed", null),
    person("morgan", "Morgan", "Reed", null),
    person("avery", "Avery", "Stone", "morgan"),
    person("robin", "Robin", "Stone", "avery"),
  ]);

  const open = initialOpenIds(tree);

  expect(open).toEqual(new Set(["morgan", "taylor"]));
  expect(visibleIds(tree, open)).toEqual(["morgan", "avery", "taylor"]);
});

it("shows a manager's reports when the manager opens", () => {
  const tree = buildOrgTree([
    person("root", "Morgan", "Reed", null),
    person("manager", "Avery", "Stone", "root"),
    person("report", "Taylor", "Stone", "manager"),
  ]);

  const open = toggleOpen(initialOpenIds(tree), "manager");

  expect(visibleIds(tree, open)).toEqual(["root", "manager", "report"]);
});

it("hides a closed manager's branch and restores its open descendants on reopening", () => {
  const tree = buildOrgTree([
    person("root", "Morgan", "Reed", null),
    person("manager", "Avery", "Stone", "root"),
    person("team-lead", "Taylor", "Stone", "manager"),
    person("report", "Robin", "Reed", "team-lead"),
  ]);
  const open = new Set(["root", "manager", "team-lead"]);

  const closed = toggleOpen(open, "manager");
  const reopened = toggleOpen(closed, "manager");

  expect(visibleIds(tree, closed)).toEqual(["root", "manager"]);
  expect(visibleIds(tree, reopened)).toEqual(["root", "manager", "team-lead", "report"]);
});

it("returns a new set when toggling and leaves the previous set unchanged", () => {
  const open = new Set(["root"]);

  const added = toggleOpen(open, "manager");
  const removed = toggleOpen(added, "root");

  expect(added).not.toBe(open);
  expect(open).toEqual(new Set(["root"]));
  expect(removed).not.toBe(added);
  expect(added).toEqual(new Set(["root", "manager"]));
  expect(removed).toEqual(new Set(["manager"]));
});

it("builds an empty tree from an empty list", () => {
  const tree = buildOrgTree([]);

  expect(tree).toEqual({
    people: new Map(),
    rootIds: [],
    childIds: new Map(),
    managerIds: new Map(),
  });
});

it("treats open teams as the same when only people without reports differ", () => {
  const tree = buildOrgTree([
    person("root", "Morgan", "Reed", null),
    person("manager", "Avery", "Stone", "root"),
    person("report", "Taylor", "Stone", "manager"),
    person("loner", "Robin", "Reed", null),
  ]);

  const same = sameTeamsOpen(
    tree,
    new Set(["root", "manager"]),
    new Set(["root", "manager", "report", "loner"]),
  );

  expect(same).toBe(true);
});

it("treats open teams as different when a manager is open in one set only", () => {
  const tree = buildOrgTree([
    person("root", "Morgan", "Reed", null),
    person("manager", "Avery", "Stone", "root"),
    person("report", "Taylor", "Stone", "manager"),
  ]);

  expect(sameTeamsOpen(tree, new Set(["root"]), new Set(["root", "manager"]))).toBe(false);
});

function person(
  id: string,
  firstName: string,
  lastName: string,
  managerId: string | null,
): OrgPerson {
  return { id, firstName, lastName, managerId };
}
