import { expect, it } from "vitest";
import type { ModuleOptionsContribution } from "@getbroccoli/sdk/module";

import { parseModuleOptionDeclarations } from "./moduleOptionsDeclaration";

const options = {
  label: "Example",
  declared: {
    keyPrefix: {
      kind: "text",
      label: "Key prefix",
      description: "2 to 5 capital letters.",
      pattern: "[A-Z]{2,5}",
      maxLength: 5,
      default: "ISS",
    },
    startNumber: { kind: "integer", label: "Start number", min: 1, default: 1 },
  },
  changedBy: ["example.COORDINATOR"],
} satisfies ModuleOptionsContribution;

it("reads a module's options in the order it declares them, a text one at most 200 characters by default", () => {
  const declared = declare({
    ...options,
    declared: { note: { kind: "text", label: "Note", default: "" }, ...options.declared },
  });

  expect(declared.options.map(({ key }) => key)).toEqual(["note", "keyPrefix", "startNumber"]);
  expect(declared.options[0]).toMatchObject({ kind: "text", maxLength: 200 });
  expect(declared).toMatchObject({ moduleId: "example", label: "Example" });
});

it("leaves out a module that declares no options", () => {
  const parsed = parseModuleOptionDeclarations([{ id: "other", profiles: [] }]);

  expect(parsed.size).toBe(0);
});

it.each(["KeyPrefix", "key-prefix", "1prefix", "k".repeat(41)])(
  "refuses an option keyed %s",
  (key) => {
    expect(() => declare({ ...options, declared: { [key]: options.declared.keyPrefix } })).toThrow(
      new Error(
        `Module example: option ${key} must be keyed with a lowercase letter, then at most 39 letters or digits.`,
      ),
    );
  },
);

it("refuses more than 20 options", () => {
  const declared = Object.fromEntries(
    Array.from({ length: 21 }, (_, index) => [`option${index}`, options.declared.startNumber]),
  );

  expect(() => declare({ ...options, declared })).toThrow(
    new Error("Module example: declares more than 20 options."),
  );
});

it.each([
  { path: "label", option: { ...options.declared.keyPrefix, label: "" } },
  { path: "label", option: { ...options.declared.keyPrefix, label: "x".repeat(61) } },
  { path: "description", option: { ...options.declared.keyPrefix, description: "x".repeat(201) } },
  { path: "maxLength", option: { ...options.declared.keyPrefix, maxLength: 201 } },
  { path: "kind", option: { ...options.declared.keyPrefix, kind: "date" } },
  { path: "min", option: { ...options.declared.startNumber, min: 1.5 } },
  { path: "max", option: { ...options.declared.startNumber, max: 2 ** 31 } },
])("refuses an option with an invalid $path", ({ path, option }) => {
  expect(() => declare({ ...options, declared: { keyPrefix: option } } as never)).toThrow(
    new Error(`Module example: option keyPrefix has an invalid ${path}.`),
  );
});

it("refuses a module label longer than 60 characters", () => {
  expect(() => declare({ ...options, label: "x".repeat(61) })).toThrow(
    new Error("Module example: options have an invalid label."),
  );
});

it("refuses a pattern that does not compile", () => {
  const keyPrefix = { ...options.declared.keyPrefix, pattern: "[A-Z" };

  expect(() => declare({ ...options, declared: { keyPrefix } })).toThrow(
    new Error("Module example: option keyPrefix has a pattern that does not compile."),
  );
});

it("refuses a min above the max", () => {
  const startNumber = { ...options.declared.startNumber, min: 10, max: 5, default: 10 };

  expect(() => declare({ ...options, declared: { startNumber } })).toThrow(
    new Error("Module example: option startNumber has a min above its max."),
  );
});

it("reports every refused option", () => {
  const keyPrefix = { ...options.declared.keyPrefix, pattern: "[A-Z" };
  const startNumber = { ...options.declared.startNumber, min: 10, max: 5, default: 10 };

  expect(() => declare({ ...options, declared: { keyPrefix, startNumber } })).toThrow(
    new Error(
      "Module example: option keyPrefix has a pattern that does not compile.\n" +
        "Module example: option startNumber has a min above its max.",
    ),
  );
});

it.each([
  { key: "keyPrefix", option: { ...options.declared.keyPrefix, default: "iss" } },
  { key: "keyPrefix", option: { ...options.declared.keyPrefix, default: "ISSUE", maxLength: 4 } },
  { key: "startNumber", option: { ...options.declared.startNumber, default: 0 } },
])("refuses a default that breaks its own rules ($key)", ({ key, option }) => {
  expect(() => declare({ ...options, declared: { [key]: option } })).toThrow(
    new Error(`Module example: option ${key} has a default that breaks its own rules.`),
  );
});

it("anchors the pattern, so a default matching only part of it is refused", () => {
  const keyPrefix = { ...options.declared.keyPrefix, default: "ISSUES1" };

  expect(() => declare({ ...options, declared: { keyPrefix } })).toThrow(
    new Error("Module example: option keyPrefix has a default that breaks its own rules."),
  );
});

it.each(["ADMIN", "custom.1", "other.COORDINATOR"])(
  "refuses %s in changedBy, which is not a profile the module declares",
  (profile) => {
    expect(() => declare({ ...options, changedBy: [profile] })).toThrow(
      new Error(
        `Module example: options name ${profile} in changedBy, which is not a profile this module declares.`,
      ),
    );
  },
);

it("refuses an entry in changedBy that is not a profile key, even before a valid-looking one", () => {
  const changedBy = [undefined, "other.COORDINATOR"] as unknown as string[];

  expect(() => declare({ ...options, changedBy })).toThrow(
    new Error("Module example: options have an invalid changedBy."),
  );
});

function declare(contribution: ModuleOptionsContribution) {
  const parsed = parseModuleOptionDeclarations([
    { id: "example", options: contribution, profiles: ["example.COORDINATOR"] },
  ]);
  return parsed.get("example")!;
}
