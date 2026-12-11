import { expect, it } from "vitest";
import { MAX_REVIEW_RETURN_PATH_LENGTH, reviewPeoplePage, safeReviewReturnPath } from "../domain";

it("keeps a same-origin return path with its query", () => {
  expect(safeReviewReturnPath("/projects/123?view=timeline")).toBe("/projects/123?view=timeline");
});

it("keeps a return path at the length limit", () => {
  const path = `/${"a".repeat(MAX_REVIEW_RETURN_PATH_LENGTH - 1)}`;
  expect(safeReviewReturnPath(path)).toBe(path);
});

it.each([
  "",
  "projects/123",
  "https://elsewhere.example.com/x",
  "//elsewhere.example.com/x",
  "/\\elsewhere.example.com",
  "/projects//123",
  `/${"a".repeat(MAX_REVIEW_RETURN_PATH_LENGTH)}`,
])("returns to the preview's start for the unsafe path %j", (value) => {
  expect(safeReviewReturnPath(value)).toBe("/");
});

const person = { id: "owner", name: "Ben Okafor", label: "Employee", sample: false };

it("reads a people page without job titles and managers", () => {
  const page = { people: [person], nextAfter: null };
  expect(reviewPeoplePage.parse(page)).toEqual(page);
});

it("keeps a person's job title and the manager in the same list", () => {
  const page = {
    people: [{ ...person, jobTitle: "Finance Analyst", managerId: "mark" }],
    nextAfter: null,
  };
  expect(reviewPeoplePage.parse(page)).toEqual(page);
});
