import { expect, it } from "vitest";

import { buildOrgTree, dimmedIds, shownIds } from "./orgChartTree";

it("dims nobody with no department picked", () => {
  expect(dimmedIds(company(), undefined)).toEqual(new Set());
});

it("dims Sales people and people without a department when Engineering is picked", () => {
  expect(dimmedIds(company(), "engineering")).toEqual(new Set(["ceo", "sam", "nia"]));
});

it("dims everyone when the picked department has nobody in it", () => {
  expect(dimmedIds(company(), "gone")).toEqual(new Set(["ceo", "eve", "eli", "sam", "nia"]));
});

it("leaves the shown people as they are when a department is picked", () => {
  const people = company();
  const tree = buildOrgTree(people);
  const before = shownIds(tree, null, new Set());

  dimmedIds(people, "engineering");

  expect(shownIds(tree, null, new Set())).toEqual(before);
});

function company() {
  return [
    person("ceo", null, null),
    person("eve", "ceo", "engineering"),
    person("eli", "eve", "engineering"),
    person("sam", "ceo", "sales"),
    person("nia", "sam", null),
  ];
}

function person(id: string, managerId: string | null, departmentId: string | null) {
  return {
    id,
    firstName: id,
    lastName: "Person",
    managerId,
    department: departmentId === null ? null : { id: departmentId },
  };
}
