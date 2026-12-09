import { expect, it } from "vitest";

import { parseModuleOptionDeclarations } from "./moduleOptionsDeclaration";
import { currentModuleOptionValues, parseModuleOptionValues } from "./moduleOptionValues";

const declared = parseModuleOptionDeclarations([
  {
    id: "example",
    profiles: [],
    options: {
      label: "Example",
      declared: {
        keyPrefix: {
          kind: "text",
          label: "Key prefix",
          pattern: "[A-Z]{2,5}",
          maxLength: 5,
          default: "ISS",
        },
        startNumber: { kind: "integer", label: "Start number", min: 1, max: 1000, default: 1 },
        note: { kind: "text", label: "Note", default: "" },
      },
    },
  },
]).get("example")!;

it("reads the options that change by key", () => {
  expect(parseModuleOptionValues(declared, { keyPrefix: "BRO", startNumber: 400 })).toEqual({
    keyPrefix: "BRO",
    startNumber: 400,
  });
});

it.each([
  { values: { keyPrefix: "bro" }, field: "keyPrefix", code: "invalid" },
  { values: { keyPrefix: "x".repeat(10_000) }, field: "keyPrefix", code: "too_long" },
  { values: { keyPrefix: 12 }, field: "keyPrefix", code: "invalid" },
  { values: { keyPrefix: null }, field: "keyPrefix", code: "invalid" },
  { values: { keyPrefix: { value: "BRO" } }, field: "keyPrefix", code: "invalid" },
  { values: { startNumber: 1.5 }, field: "startNumber", code: "not_integer" },
  { values: { startNumber: "400" }, field: "startNumber", code: "invalid" },
  { values: { startNumber: 0 }, field: "startNumber", code: "too_small" },
  { values: { startNumber: 1001 }, field: "startNumber", code: "too_large" },
  { values: { colour: "red" }, field: "colour", code: "unknown" },
  { values: { note: "a\u0000b" }, field: "note", code: "invalid" },
  { values: { note: "two\nlines" }, field: "note", code: "invalid" },
  { values: { note: "a\uD800b" }, field: "note", code: "invalid" },
])("refuses $values as $code", ({ values, field, code }) => {
  expect(() => parseModuleOptionValues(declared, values)).toThrow(refusedFor(field, code));
});

it.each([null, [], "BRO"])("refuses %j where an object of values belongs", (values) => {
  expect(() => parseModuleOptionValues(declared, values)).toThrow(refusedFor("values", "invalid"));
});

it("reads a never changed option as its default", () => {
  expect(currentModuleOptionValues(declared, { startNumber: 400 }).values).toEqual({
    keyPrefix: "ISS",
    startNumber: 400,
    note: "",
  });
});

it("reads a stored value the declaration no longer allows as its default and names it", () => {
  const current = currentModuleOptionValues(declared, { keyPrefix: "bro", dropped: "x" });

  expect(current).toEqual({
    values: { keyPrefix: "ISS", startNumber: 1, note: "" },
    ignored: ["keyPrefix"],
  });
});

function refusedFor(field: string, code: string) {
  return expect.objectContaining({
    code: "INVALID_INPUT",
    fieldErrors: [{ field, code }],
  }) as unknown;
}
