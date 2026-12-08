import { expect, it } from "vitest";

import {
  branchManagerIds,
  buildOrgTree,
  focusOn,
  initialOpenIds,
  managerLine,
  nearestShownId,
  pressChip,
  shownIds,
  visibleIds,
  type OrgPerson,
} from "./orgChartTree";

it("gives a person's managers top down, from the root", () => {
  const tree = companyTree();

  expect(managerLine(tree, "daniel")).toEqual(["ceo", "cto"]);
});

it("gives an empty line for a root and for someone not in the chart", () => {
  const tree = companyTree();

  expect(managerLine(tree, "ceo")).toEqual([]);
  expect(managerLine(tree, "gone")).toEqual([]);
});

it("stops a line in a loop at the root the tree chose", () => {
  const tree = buildOrgTree([
    person("a", "Ada", "Reed", "b"),
    person("b", "Ben", "Reed", "a"),
    person("c", "Cal", "Reed", "b"),
  ]);

  expect(managerLine(tree, "c")).toEqual(["a", "b"]);
});

it("shows the focused person's line, the person and their reports, and hides the rest", () => {
  const tree = companyTree();

  const shown = shownIds(tree, "daniel", new Set(["daniel"]));

  expect(shown).toEqual(["ceo", "cto", "daniel", "ada", "ben", "cal", "dee"]);
});

it("opens a deeper level under a focus when a report's chip is pressed", () => {
  const tree = companyTree();

  const view = pressChip(tree, focusOn("daniel"), "cal");

  expect(shownIds(tree, view.focusId, view.openIds)).toEqual([
    "ceo",
    "cto",
    "daniel",
    "ada",
    "ben",
    "cal",
    "eli",
    "dee",
  ]);
});

it("counts as a branch's managers only the people in it who have reports", () => {
  const tree = companyTree();

  expect(branchManagerIds(tree, "daniel")).toEqual(new Set(["daniel", "cal"]));
});

it("shows the whole focused branch and nothing outside it on Expand all", () => {
  const tree = companyTree();

  const shown = shownIds(tree, "daniel", branchManagerIds(tree, "daniel"));

  expect(shown).toEqual(["ceo", "cto", "daniel", "ada", "ben", "cal", "eli", "dee"]);
});

it("leaves the line and the focused person on Collapse", () => {
  const tree = companyTree();

  const shown = shownIds(tree, "daniel", new Set());

  expect(shown).toEqual(["ceo", "cto", "daniel"]);
});

it("shows everyone on Expand all without a focus", () => {
  const tree = companyTree();

  const shown = shownIds(tree, null, branchManagerIds(tree, null));

  expect(shown).toEqual([
    "ceo",
    "cto",
    "daniel",
    "ada",
    "ben",
    "cal",
    "eli",
    "dee",
    "dina",
    "priya",
    "zed",
    "zoe",
  ]);
});

it("leaves only the roots on Collapse without a focus", () => {
  const tree = companyTree();

  const shown = shownIds(tree, null, new Set());

  expect(shown).toEqual(["ceo", "zed"]);
});

it("returns to the opening view on All", () => {
  const tree = companyTree();
  const open = initialOpenIds(tree);

  expect(shownIds(tree, null, open)).toEqual(visibleIds(tree, open));
});

it("focuses a manager on the line when their chip is pressed", () => {
  const tree = companyTree();

  const view = pressChip(tree, focusOn("daniel"), "cto");

  expect(view).toEqual({ focusId: "cto", openIds: new Set(["cto"]) });
  expect(shownIds(tree, view.focusId, view.openIds)).toEqual(["ceo", "cto", "daniel", "dina"]);
});

it("keeps the focus when a chip off the line is pressed", () => {
  const tree = companyTree();

  const view = pressChip(tree, focusOn("daniel"), "cal");

  expect(view).toEqual({ focusId: "daniel", openIds: new Set(["daniel", "cal"]) });
});

it("shows a focused root and their reports with no line", () => {
  const tree = companyTree();

  const shown = shownIds(tree, "zed", new Set(["zed"]));

  expect(shown).toEqual(["zed", "zoe"]);
});

it("shows the opening view for a focus on someone not in the chart", () => {
  const tree = companyTree();

  const shown = shownIds(tree, "gone", initialOpenIds(tree));

  expect(shown).toEqual(["ceo", "cto", "priya", "zed", "zoe"]);
});

it("focuses a person with their own team open one level", () => {
  expect(focusOn("daniel")).toEqual({ focusId: "daniel", openIds: new Set(["daniel"]) });
});

it("returns a new view on a chip press and leaves the previous view unchanged", () => {
  const tree = companyTree();
  const view = focusOn("daniel");

  const next = pressChip(tree, view, "cal");

  expect(next).not.toBe(view);
  expect(next.openIds).not.toBe(view.openIds);
  expect(view).toEqual({ focusId: "daniel", openIds: new Set(["daniel"]) });
});

it("moves to the removed person's manager when that manager is shown", () => {
  const tree = companyTree();

  expect(nearestShownId(tree, "cal", ["ceo", "cto", "daniel", "ada"])).toBe("daniel");
});

it("moves to the manager's manager when the manager is hidden too", () => {
  const tree = companyTree();

  expect(nearestShownId(tree, "cal", ["ceo", "cto", "priya"])).toBe("cto");
});

it("moves to the first shown card when nobody on the line is shown", () => {
  const tree = companyTree();

  expect(nearestShownId(tree, "zoe", ["daniel", "ada"])).toBe("daniel");
});

it("moves nowhere when nothing is shown", () => {
  const tree = companyTree();

  expect(nearestShownId(tree, "cal", [])).toBeNull();
});

function companyTree() {
  return buildOrgTree([
    person("ceo", "Olivia", "Ceo", null),
    person("cto", "Oliver", "Cto", "ceo"),
    person("priya", "Priya", "Cfo", "ceo"),
    person("daniel", "Daniel", "Okafor", "cto"),
    person("dina", "Dina", "Okafor", "cto"),
    person("ada", "Ada", "Report", "daniel"),
    person("ben", "Ben", "Report", "daniel"),
    person("cal", "Cal", "Report", "daniel"),
    person("dee", "Dee", "Report", "daniel"),
    person("eli", "Eli", "Deep", "cal"),
    person("zed", "Zed", "Other", null),
    person("zoe", "Zoe", "Other", "zed"),
  ]);
}

function person(
  id: string,
  firstName: string,
  lastName: string,
  managerId: string | null,
): OrgPerson {
  return { id, firstName, lastName, managerId };
}
