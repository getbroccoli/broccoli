import { expect, test } from "vitest";

import {
  EMPLOYEE_VISIBILITIES,
  categoryVisibilityText,
  employeeFileReaders,
  employeeVisibility,
  visibilityText,
} from "./visibility";

test("every employee visibility reads as the people ticked for it", () => {
  const ticked = EMPLOYEE_VISIBILITIES.map(employeeFileReaders);

  expect(ticked).toEqual([
    { employee: false, manager: false },
    { employee: true, manager: false },
    { employee: false, manager: true },
    { employee: true, manager: true },
  ]);
  expect(ticked.map(employeeVisibility)).toEqual(EMPLOYEE_VISIBILITIES);
});

test("the employee reads who can see their own file as themselves", () => {
  const texts = EMPLOYEE_VISIBILITIES.map((visibility) => visibilityText(visibility, true));

  expect(texts).toEqual([
    "Only HR",
    "HR and you",
    "HR and your manager",
    "HR, you and your manager",
  ]);
});

test("sensitive HR-only categories name the narrower audience", () => {
  expect(categoryVisibilityText({ sensitive: true, visibility: "VISIBLE_TO_HR_ONLY" })).toBe(
    "Owner and profiles with explicit access",
  );
});

test("employee category text keeps the viewer's own wording for shared files", () => {
  expect(
    categoryVisibilityText(
      { sensitive: true, visibility: "VISIBLE_TO_HR_AND_EMPLOYEE" },
      (visibility) => visibilityText(visibility, true),
    ),
  ).toBe("HR and you");
});
