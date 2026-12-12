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

it("keeps a valid month literal and rejects malformed month values", () => {
  const required = {
    ...warranty,
    values: {
      month: { path: "/month", recordType: null, input: { kind: "month", required: true } },
    },
  } satisfies CheckedPageStep;
  const optional = {
    ...required,
    values: { month: { ...required.values.month, input: { kind: "month", required: false } } },
  } satisfies CheckedPageStep;

  for (const month of ["0001-01", "2026-12", "9999-12"]) {
    expect(valuesOf(required, { month }, canonicalId, true)).toEqual({ values: { month } });
  }
  expect(valuesOf(optional, { month: "" }, canonicalId, true)).toEqual({
    values: { month: null },
  });
  for (const month of ["", "0000-01", "10000-01", "2026-00", "2026-13", "2026-1", "2026-12-01"]) {
    expect(valuesOf(required, { month }, canonicalId, true)).toEqual({
      refused: { outcome: "value_unfit", value: "month" },
    });
  }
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
