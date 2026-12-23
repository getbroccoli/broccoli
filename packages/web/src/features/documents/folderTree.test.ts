import { expect, it } from "vitest";

import { folderBranch, folderPath, placeOptions, startPlaceKey } from "./folderTree";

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

it("starts at the open folder, else at its category's top level, else at the first place", () => {
  const options = placeOptions([
    { category: { key: "contract", name: "Contract" }, folders: [] },
    { category: { key: "payslips", name: "Payslips" }, folders },
  ]);

  expect(startPlaceKey(options, { category: "payslips", folder: "q1" })).toBe("payslips/q1");
  expect(startPlaceKey(options, { category: "payslips", folder: "deleted" })).toBe("payslips/");
  expect(startPlaceKey(options, {})).toBe("contract/");
});

it("calls the top level No folder when the company keeps documents without categories", () => {
  const options = placeOptions([
    { category: { key: "general_employee", name: "Employee files", general: true }, folders: [] },
  ]);

  expect(options.map(({ name }) => name)).toEqual(["No folder"]);
});

it("names the only place offered when the company has other categories", () => {
  const files = {
    category: { key: "general_employee", name: "Employee files", general: true },
    folders: [],
  };
  const contracts = { category: { key: "contracts", name: "Contracts" }, folders: [] };

  const options = placeOptions([files], [files, contracts]);

  expect(options.map(({ name }) => name)).toEqual(["Employee files"]);
});
