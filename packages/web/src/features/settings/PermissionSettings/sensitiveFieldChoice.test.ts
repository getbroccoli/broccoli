import { expect, it } from "vitest";

import { grantsOf, type Ticks } from "./profileGrid";
import {
  offersSensitiveFieldChoice,
  sensitiveFieldChoiceOf,
  withSensitiveFieldChoice,
} from "./sensitiveFieldChoice";

it("View names the field on every viewing row and nowhere else", () => {
  const ticks: Ticks = { self: ["read", "update"], all_reports: ["read"] };

  const chosen = withSensitiveFieldChoice(ticks, salaryBand, { view: true, edit: false });

  expect(grantsOf("employee", chosen)).toEqual([
    { object: "employee", actions: ["read"], scope: "self", sensitiveFields: [salaryBand] },
    { object: "employee", actions: ["update"], scope: "self", fields: "*" },
    { object: "employee", actions: ["read"], scope: "all_reports", sensitiveFields: [salaryBand] },
  ]);
  expect(sensitiveFieldChoiceOf(chosen, salaryBand)).toEqual({ view: true, edit: false });
});

it("Edit names it only where the row edits", () => {
  const ticks: Ticks = { self: ["read", "update"], all: ["read"] };

  const chosen = withSensitiveFieldChoice(ticks, salaryBand, { view: true, edit: true });

  expect(grantsOf("employee", chosen)).toEqual([
    {
      object: "employee",
      actions: ["read", "update"],
      scope: "self",
      fields: "*",
      sensitiveFields: [salaryBand],
    },
    { object: "employee", actions: ["read"], scope: "all", sensitiveFields: [salaryBand] },
  ]);
});

it("unticking View clears Edit too", () => {
  const ticks: Ticks = {
    self: ["read", "update"],
    all: ["read"],
    fields: {
      self: { edit: "*", sensitiveView: [salaryBand], sensitiveEdit: [salaryBand] },
      all: { edit: "*", sensitiveView: [salaryBand], sensitiveEdit: [] },
    },
  };

  const chosen = withSensitiveFieldChoice(ticks, salaryBand, { view: false, edit: true });

  expect(grantsOf("employee", chosen)).toEqual([
    { object: "employee", actions: ["update"], scope: "self", fields: "*" },
    { object: "employee", actions: ["read"], scope: "all" },
  ]);
  expect(sensitiveFieldChoiceOf(chosen, salaryBand)).toEqual({ view: false, edit: false });
});

it("a profile without View on the object is not offered", () => {
  expect(offersSensitiveFieldChoice({ all: ["create"] })).toBe(false);
  expect(offersSensitiveFieldChoice({ self: ["read"] })).toBe(true);
});

const salaryBand = "custom.salaryBand";
