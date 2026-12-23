import { expect, it } from "vitest";

import { fullObjectLabel, objectInWords, objectLabel } from "./objectLabel";

it.each([
  ["employee", "People"],
  ["acme.fleet.jobSheet", "Job sheet"],
  ["acme.fleet.spare_part", "Spare part"],
])("names %s %s", (object, label) => {
  expect(objectLabel(object)).toBe(label);
});

it.each([
  ["employee", "People"],
  ["acme.fleet.jobSheet", "Fleet · Job sheet"],
])("names %s %s where nothing else names its module", (object, label) => {
  expect(fullObjectLabel(object)).toBe(label);
});

it.each([
  ["employee", "People"],
  ["acme.fleet.jobSheet", "Job sheet in Fleet"],
])("names %s %s inside a sentence", (object, label) => {
  expect(objectInWords(object)).toBe(label);
});
