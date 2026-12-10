import { expect, it } from "vitest";
import { z } from "zod";
import type { ActionStepDeclaration, PageStepDeclaration } from "@getbroccoli/sdk/processes";

import { actionProblem, resolvedParam, selectedRecordTypeOf } from "./actionParams";
import type { CheckedPageStep } from "./pageSteps";

it("resolves a $step reference inside an object param", () => {
  const values = { "custom.warrantyEnd": { $step: "warranty.values.warrantyEnd" } };

  const resolved = resolvedParam(values, { warranty: { warrantyEnd: "2027-03-01" } }, "asset-1");

  expect(resolved).toEqual({ "custom.warrantyEnd": "2027-03-01" });
});

it("resolves a $run subject reference inside an object param", () => {
  const values = { "custom.asset": { $run: "subject" } };

  expect(resolvedParam(values, {}, "asset-1")).toEqual({ "custom.asset": "asset-1" });
});

it("keeps an entry named __proto__ inside an object param as its own entry", () => {
  const values = Object.fromEntries([["__proto__", { $step: "warranty.values.warrantyEnd" }]]);

  const resolved = resolvedParam(values, { warranty: { warrantyEnd: "2027-03-01" } }, "asset-1");

  expect(Object.getPrototypeOf(resolved)).toBe(Object.prototype);
  expect(Object.entries(resolved as object)).toEqual([["__proto__", "2027-03-01"]]);
});

it("leaves out an entry of an object param whose step was never visited", () => {
  const values = { "custom.warrantyEnd": { $step: "warranty.values.warrantyEnd" } };

  expect(resolvedParam(values, {}, "asset-1")).toEqual({});
});

it("leaves out an entry of an object param whose page value is empty", () => {
  const values = { "custom.warrantyEnd": { $step: "warranty.values.warrantyEnd" } };

  expect(resolvedParam(values, { warranty: { warrantyEnd: null } }, "asset-1")).toEqual({});
});

it("keeps a literal null entry of an object param", () => {
  expect(resolvedParam({ "custom.size": null }, {}, "asset-1")).toEqual({ "custom.size": null });
});

it("finds the record type of a list selection a reference inside an object param reads", () => {
  const values = { "custom.asset": { $step: "pick.values.asset" } };

  expect(selectedRecordTypeOf(values, new Map([["pick", pick]]))).toBe("acme.example.Asset");
});

it("accepts a reference inside an object param that the param's schema would refuse as a literal", () => {
  expect(problemOf({ "custom.warrantyEnd": { $step: "warranty.values.warrantyEnd" } })).toBeNull();
});

it.for(["missing.values.warrantyEnd", "warranty.values.missing"])(
  "refuses %s inside an object param as it would at the top level",
  (reference) => {
    const key = reference.split(".")[0];

    expect(problemOf({ "custom.warrantyEnd": { $step: reference } })).toBe(
      `reads ${reference}, which step ${key} does not return`,
    );
  },
);

it("keeps the schema check of an object param holding literals only", () => {
  expect(problemOf({ "custom.warrantyEnd": 2027 })).toBe(
    "gives action records.setFields param values a value its schema refuses",
  );
});

it("checks the literal entries of an object param that also holds references", () => {
  const values = {
    "custom.warrantyEnd": { $step: "warranty.values.warrantyEnd" },
    "custom.year": 2027,
  };

  expect(problemOf(values)).toBe(
    "gives action records.setFields param values a value its schema refuses",
  );
});

it("refuses a reference nested in an object where the param's schema expects a string", () => {
  const values = { "custom.warrantyEnd": null };

  expect(problemOf(values, { id: { $run: "subject" } })).toBe(
    "gives action records.setFields param recordId a value its schema refuses",
  );
});

const setFields = {
  params: z.strictObject({
    recordType: z.string(),
    recordId: z.string(),
    values: z.record(z.string(), z.string().nullable()),
  }),
  run: () => Promise.resolve(),
};

const warranty: PageStepDeclaration = {
  key: "warranty",
  kind: "page",
  page: "warranty",
  results: ["save"],
  values: { warrantyEnd: "/warranty/warrantyEnd" },
};

const pick = {
  key: "pick",
  values: { asset: { path: "/list/selected", recordType: "acme.example.Asset", selected: true } },
} as unknown as CheckedPageStep;

function problemOf(values: unknown, recordId: unknown = { $run: "subject" }): string | null {
  const save: ActionStepDeclaration = {
    key: "save",
    kind: "action",
    after: [{ step: "warranty", when: { result: "save" } }],
    action: {
      name: "records.setFields",
      params: { recordType: "acme.example.Asset", recordId, values },
    },
  };
  return actionProblem(save, [warranty, save], { "records.setFields": setFields });
}
