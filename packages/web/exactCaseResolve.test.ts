import { expect, it } from "vitest";

import { exactCaseDirectory, exactCaseFile, indexSource } from "./exactCaseResolve";

const history = ["TextDiff.tsx", "textDiff.test.ts", "textDiff.ts"];

it("picks the component when a helper differs only by case", () => {
  expect(exactCaseFile(history, "TextDiff")).toBe("TextDiff.tsx");
});

it("picks the icon component when its helper differs only by case", () => {
  expect(
    exactCaseFile(["OptionIcon.tsx", "optionIcon.test.ts", "optionIcon.ts"], "OptionIcon"),
  ).toBe("OptionIcon.tsx");
});

it("leaves an exact helper name for Vite", () => {
  expect(exactCaseFile(history, "textDiff")).toBeNull();
});

it("leaves a name with no case collision for Vite", () => {
  expect(exactCaseFile(["HistoryRow.tsx"], "HistoryRow")).toBeNull();
});

it("prefers the exact folder when a helper differs only by case", () => {
  expect(
    exactCaseDirectory(
      [
        { name: "PersonalListViews", directory: true },
        { name: "personalListViews.ts", directory: false },
        { name: "personalListViews.test.ts", directory: false },
      ],
      "PersonalListViews",
    ),
  ).toBe("PersonalListViews");
});

it("leaves a folder with no case collision for Vite", () => {
  expect(
    exactCaseDirectory([{ name: "PersonalListViews", directory: true }], "PersonalListViews"),
  ).toBeNull();
});

it("leaves a file and folder that share a name for Vite", () => {
  expect(
    exactCaseDirectory(
      [
        { name: "_authenticated", directory: true },
        { name: "_authenticated.tsx", directory: false },
      ],
      "_authenticated",
    ),
  ).toBeNull();
});

it("names the folder index in Vite's extension order", () => {
  expect(indexSource(["PersonalListViews.tsx", "index.ts"])).toBe("index.ts");
});
