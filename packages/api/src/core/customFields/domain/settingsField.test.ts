import { expect, it } from "vitest";

import {
  nextPosition,
  optionIds,
  settingsFieldErrors,
  settingsFieldId,
  settingsFieldLimitErrors,
} from "./settingsField";

it("names a field after its label in camel case under custom", () => {
  expect(settingsFieldId("T-shirt size", [])).toBe("custom.tShirtSize");
});

it("numbers a field id another field already takes", () => {
  expect(settingsFieldId("T-shirt size", ["custom.tShirtSize"])).toBe("custom.tShirtSize2");
});

it("names a field whose label has no letters field1", () => {
  expect(settingsFieldId("123", [])).toBe("custom.field1");
});

it("names options after their labels in camel case", () => {
  expect(optionIds(["S", "Extra large"], [])).toEqual(["s", "extraLarge"]);
});

it("names options whose labels have no letters option1, option2", () => {
  expect(optionIds(["1", "2"], [])).toEqual(["option1", "option2"]);
});

it("numbers a new option id the field's options already take", () => {
  expect(optionIds(["Extra-large", "1"], ["extraLarge", "option1"])).toEqual([
    "extraLarge2",
    "option2",
  ]);
});

it("accepts a choice with a unique label and active options", () => {
  expect(settingsFieldErrors(tShirtSize, ["Job title", "Territory"])).toEqual([]);
});

it("refuses a blank label", () => {
  expect(settingsFieldErrors({ ...tShirtSize, label: "  " }, [])).toEqual([
    { field: "label", code: "required" },
  ]);
});

it("accepts a label of 80 characters and refuses one of 81", () => {
  expect(settingsFieldErrors({ ...tShirtSize, label: "a".repeat(80) }, [])).toEqual([]);
  expect(settingsFieldErrors({ ...tShirtSize, label: "a".repeat(81) }, [])).toEqual([
    { field: "label", code: "too_long" },
  ]);
});

it("refuses a label with a null character", () => {
  expect(settingsFieldErrors({ ...tShirtSize, label: "T-shirt\u0000size" }, [])).toEqual([
    { field: "label", code: "invalid" },
  ]);
});

it("refuses a label another active field of the record type has, ignoring case", () => {
  expect(settingsFieldErrors({ ...tShirtSize, label: "job TITLE" }, ["Job title"])).toEqual([
    { field: "label", code: "taken" },
  ]);
});

it("refuses two options with one label, ignoring case", () => {
  const options = [option("Small"), option("small")];

  expect(settingsFieldErrors({ ...tShirtSize, options }, [])).toEqual([
    { field: "options", code: "taken" },
  ]);
});

it("refuses two options whose labels differ only in spaces and case", () => {
  const options = [option("S"), option(" s")];

  expect(settingsFieldErrors({ ...tShirtSize, options }, [])).toEqual([
    { field: "options", code: "taken" },
  ]);
});

it.for(["", "  "])("refuses a blank option label %j", (label) => {
  const options = [option("S"), option(label)];

  expect(settingsFieldErrors({ ...tShirtSize, options }, [])).toEqual([
    { field: "options", code: "required" },
  ]);
});

it("accepts an option label of 80 characters and refuses one of 81", () => {
  const options = (label: string) => [option("S"), option(label)];

  expect(settingsFieldErrors({ ...tShirtSize, options: options("a".repeat(80)) }, [])).toEqual([]);
  expect(settingsFieldErrors({ ...tShirtSize, options: options("a".repeat(81)) }, [])).toEqual([
    { field: "options", code: "too_long" },
  ]);
});

it("refuses an option label with a null character", () => {
  const options = [option("S"), option("a\u0000b")];

  expect(settingsFieldErrors({ ...tShirtSize, options }, [])).toEqual([
    { field: "options", code: "invalid" },
  ]);
});

it("refuses a choice without an active option", () => {
  const options = [{ label: "S", active: false }];

  expect(settingsFieldErrors({ ...tShirtSize, options }, [])).toEqual([
    { field: "options", code: "required" },
  ]);
});

it("refuses options on a field that is not a choice", () => {
  expect(settingsFieldErrors({ ...tShirtSize, type: "text" }, [])).toEqual([
    { field: "options", code: "invalid" },
  ]);
});

it("accepts 100 options and refuses 101", () => {
  const options = (count: number) => Array.from({ length: count }, (_, i) => option(`Size ${i}`));

  expect(settingsFieldErrors({ ...tShirtSize, options: options(100) }, [])).toEqual([]);
  expect(settingsFieldErrors({ ...tShirtSize, options: options(101) }, [])).toEqual([
    { field: "options", code: "too_many" },
  ]);
});

it("accepts a 100th Settings field on a record type and refuses a 101st", () => {
  expect(settingsFieldLimitErrors(99)).toEqual([]);
  expect(settingsFieldLimitErrors(100)).toEqual([{ field: "recordType", code: "too_many" }]);
});

it("puts a new field 10 after the highest position of its record type", () => {
  expect(nextPosition([10, 60, 25])).toBe(70);
});

it("puts the first field of a record type at 10", () => {
  expect(nextPosition([])).toBe(10);
});

const option = (label: string) => ({ label, active: true });

const tShirtSize = {
  type: "choice" as const,
  label: "T-shirt size",
  options: [option("S"), option("M"), option("L")],
};
