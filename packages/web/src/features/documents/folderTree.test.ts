import { expect, it } from "vitest";

import { folderBranch, folderPath, placeOptions } from "./folderTree";

const folders = [
  { id: "2026", name: "2026", parentId: null },
  { id: "q1", name: "Q1", parentId: "2026" },
  { id: "jan", name: "January", parentId: "q1" },
  { id: "2025", name: "2025", parentId: null },
];

it("finds a folder and every folder below it", () => {
  expect(folderBranch(folders, "2026")).toEqual(new Set(["2026", "q1", "jan"]));
});

it("names the path from the top level down to a folder", () => {
  expect(folderPath(folders, "jan").map(({ name }) => name)).toEqual(["2026", "Q1", "January"]);
});

it("lists each category, then its folders depth first by name", () => {
  const options = placeOptions([{ category: { key: "payslips", name: "Payslips" }, folders }]);

  expect(options.map(({ name, depth }) => `${depth}:${name}`)).toEqual([
    "0:Payslips",
    "1:2025",
    "1:2026",
    "2:Q1",
    "3:January",
  ]);
});
