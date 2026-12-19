import type { FieldDescription, RecordPort } from "@getbroccoli/sdk/records";
import type { RecordListProps } from "@getbroccoli/web-sdk/pages";
import { expect, it } from "vitest";

import type { CanonicalId } from "./pageRecordChecks";
import { listQueryProblem } from "./listQueryProblem";

const dateField: FieldDescription = {
  name: "date",
  label: "Date",
  kind: "date",
  filterable: true,
};
const statusField: FieldDescription = {
  name: "status",
  label: "Status",
  kind: "choice",
  filterable: true,
  options: [{ id: "planned", label: "Planned" }],
};
const fields: readonly FieldDescription[] = [dateField, statusField];
const fieldMap = new Map(fields.map((field) => [field.name, field]));
const port: RecordPort = {
  label: "Job",
  labelPlural: "Jobs",
  title: "reference",
  fields,
  list: () => Promise.resolve({ edges: [], pageInfo: { hasNextPage: false, endCursor: null } }),
  read: () => Promise.resolve(new Map()),
};
const canonicalId: CanonicalId = () => null;
const RECORD_TYPE = "acme.fleet.Job";

it("accepts a state-backed exclusion like an equality", () => {
  expect(problem([{ field: "date", notIn: [{ $state: "/day" }] }])).toBeNull();
});

it("rejects a state-backed equality mixed with an exclusion", () => {
  expect(problem([{ field: "status", equals: { $state: "/s" }, notIn: ["planned"] }])).toBe(
    "filters on field status with equals and notIn together; use separate conditions",
  );
});

it("rejects a state-backed exclusion with an invalid fixed choice", () => {
  expect(problem([{ field: "status", notIn: [{ $state: "/s" }, "bogus"] }])).toBe(
    "filters on field status with an operator or value its kind does not take",
  );
});

it("rejects a state-backed exclusion over 100 operands", () => {
  const notIn = [{ $state: "/s" }, ...Array.from({ length: 100 }, () => "planned")];

  expect(problem([{ field: "status", notIn }])).toBe(
    "filters on field status with an operator or value its kind does not take",
  );
});

it("accepts a state-backed exclusion with one valid fixed choice", () => {
  expect(problem([{ field: "status", notIn: [{ $state: "/s" }, "planned"] }])).toBeNull();
});

it("rejects a state-backed inclusion over 100 operands", () => {
  const inclusions = [{ $state: "/s" }, ...Array.from({ length: 100 }, () => "planned")];

  expect(problem([{ field: "status", in: inclusions }])).toBe(
    "filters on field status with an operator or value its kind does not take",
  );
});

it("still rejects a contains filter on a date", () => {
  expect(problem([{ field: "date", contains: "2026" }])).toBe(
    "filters on field date with an operator or value its kind does not take",
  );
});

function problem(filter: RecordListProps["filter"]): string | null {
  return listQueryProblem(RECORD_TYPE, { filter }, port, fieldMap, canonicalId);
}
