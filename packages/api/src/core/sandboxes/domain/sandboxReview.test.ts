import { expect, it } from "vitest";
import {
  MAX_REVIEW_RETURN_PATH_LENGTH,
  reviewLandingPath,
  reviewMenuLabel,
  reviewPeoplePage,
  safeReviewReturnPath,
} from "../domain";

it("keeps a same-origin return path with its query", () => {
  expect(safeReviewReturnPath("/projects/123?view=timeline")).toBe("/projects/123?view=timeline");
});

it("keeps an ordinary page's path with its query", () => {
  expect(safeReviewReturnPath("/app/bikes?tab=open")).toBe("/app/bikes?tab=open");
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
  "/\t/elsewhere.example.com/x",
  "/\n/elsewhere.example.com/x",
  "/\r/elsewhere.example.com/x",
  "//[",
  `/${"a".repeat(MAX_REVIEW_RETURN_PATH_LENGTH)}`,
])("returns to the preview's start for the unsafe path %j", (value) => {
  expect(safeReviewReturnPath(value)).toBe("/");
});

it("lands on the first page the preview's menu adds to live's", () => {
  expect(reviewLandingPath(["/me", "/projects"], ["/me", "/projects", "/projects/new"])).toBe(
    "/projects/new",
  );
});

it("lands on the preview's start when its menu adds no page", () => {
  expect(reviewLandingPath(["/me", "/projects"], ["/me", "/projects"])).toBe("/");
  expect(reviewLandingPath(["/me"], [])).toBe("/");
});

it("skips a menu path that could leave the preview's host", () => {
  expect(reviewLandingPath(["/me"], ["//elsewhere.example.com/x", "/requests"])).toBe("/requests");
});

it("names the module by the first menu entry the preview adds", () => {
  const entries = [
    { moduleId: "acme.notes", label: "Notes", path: "/notes" },
    { moduleId: "acme.notes", label: "Note archive", path: "/notes/archive" },
  ];

  expect(reviewMenuLabel(["/me"], entries, "acme.notes")).toBe("Notes");
});

it("names the module by its own menu entry when the preview adds none", () => {
  const entries = [{ moduleId: "acme.notes", label: "Notes", path: "/notes" }];

  expect(reviewMenuLabel(["/me", "/notes"], entries, "acme.notes")).toBe("Notes");
});

it("names no module when neither live nor the preview shows one", () => {
  expect(reviewMenuLabel(["/me"], [], "acme.notes")).toBeNull();
  expect(
    reviewMenuLabel(["/me"], [{ moduleId: "acme.other", label: "Other", path: "/me" }], null),
  ).toBeNull();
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
