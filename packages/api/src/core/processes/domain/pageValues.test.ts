import { expect, it } from "vitest";

import type { CheckedPageStep } from "./pageSteps";
import { valuesOf } from "./pageValues";

it("keeps a date input's calendar date", () => {
  expect(
    valuesOf(warranty, { warranty: { warrantyEnd: "2027-03-01" } }, canonicalId, true),
  ).toEqual({ values: { warrantyEnd: "2027-03-01" } });
});

it.for(["2027-02-30", "soon"])("refuses %s in a date input", (text) => {
  expect(valuesOf(warranty, { warranty: { warrantyEnd: text } }, canonicalId, true)).toEqual({
    refused: { outcome: "value_unfit", value: "warrantyEnd" },
  });
});

const warranty: CheckedPageStep = {
  key: "warranty",
  page: {
    title: "Warranty",
    spec: {
      root: "page",
      elements: { page: { type: "Page", props: { title: "Warranty" }, children: [] } },
    },
  },
  next: { save: null },
  values: {
    warrantyEnd: {
      path: "/warranty/warrantyEnd",
      recordType: null,
      input: { kind: "date", required: true },
    },
  },
  assignee: null,
};

const canonicalId = () => null;
