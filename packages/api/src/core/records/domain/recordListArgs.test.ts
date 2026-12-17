/* eslint-disable max-lines -- Keep the list parsing cases together. */
import { expect, it } from "vitest";
import { parseUuid, type FieldError } from "@getbroccoli/sdk";
import type { FieldDescription } from "@getbroccoli/sdk/records";

import { parseRecordListArgs, type RecordListInput } from "./recordListArgs";

it.for(["notes", "members", "unknown"])(
  "refuses a filter on %s, which is not filterable",
  (field) => {
    expectRefusal(
      { filter: [{ field, equalsJson: "fuel" }] },
      { field: `filter.${field}`, code: "not_filterable" },
    );
  },
);

it("names the field when the requested order is not sortable", () => {
  expectRefusal(
    { order: { field: "reference", direction: "ASC" } },
    { field: "order.reference", code: "not_sortable" },
  );
});

it("orders by a sortable date-time field", () => {
  expect(
    parseRecordListArgs(fields, { order: { field: "createdAt", direction: "DESC" } }, parsing)
      .order,
  ).toEqual({ field: "createdAt", direction: "DESC" });
});

it("orders by a sortable money field", () => {
  expect(
    parseRecordListArgs(fields, { order: { field: "cost", direction: "ASC" } }, parsing).order,
  ).toEqual({ field: "cost", direction: "ASC" });
});

it.for([
  {
    name: "boolean equality",
    input: { field: "ready", equalsJson: false },
    expected: { field: "ready", equals: false },
  },
  {
    name: "link membership using canonical ids",
    input: { field: "truck", inJson: ["ABC00000-0000-4000-8000-000000000001"] },
    expected: { field: "truck", in: ["abc00000-0000-4000-8000-000000000001"] },
  },
  {
    name: "notIn on a choice",
    input: { field: "status", notInJson: ["planned"] },
    expected: { field: "status", notIn: ["planned"] },
  },
  {
    name: "notIn on a link using canonical ids",
    input: { field: "truck", notInJson: ["ABC00000-0000-4000-8000-000000000001"] },
    expected: { field: "truck", notIn: ["abc00000-0000-4000-8000-000000000001"] },
  },
  {
    name: "notIn on a person",
    input: { field: "driver", notInJson: ["00000000-0000-4000-8000-000000000002"] },
    expected: { field: "driver", notIn: ["00000000-0000-4000-8000-000000000002"] },
  },
  {
    name: "notIn on labels",
    input: { field: "labels", notInJson: ["11111111-1111-4111-8111-111111111111"] },
    expected: { field: "labels", notIn: ["11111111-1111-4111-8111-111111111111"] },
  },
  {
    name: "an empty notIn list",
    input: { field: "status", notInJson: [] },
    expected: { field: "status", notIn: [] },
  },
  {
    name: "nonempty values",
    input: { field: "driver", isEmpty: false },
    expected: { field: "driver", isEmpty: false },
  },
  {
    name: "a closed date range",
    input: { field: "date", fromJson: "2026-02-01", toJson: "2026-02-28" },
    expected: { field: "date", from: "2026-02-01", to: "2026-02-28" },
  },
  {
    name: "a lower number bound",
    input: { field: "distance", fromJson: 0 },
    expected: { field: "distance", from: 0, to: null },
  },
  {
    name: "money equality",
    input: { field: "cost", equalsJson: { minor: "18640", currency: "GBP" } },
    expected: { field: "cost", equals: { minor: "18640", currency: "GBP" } },
  },
  {
    name: "a closed money range in one currency",
    input: {
      field: "cost",
      fromJson: { minor: "80000", currency: "GBP" },
      toJson: { minor: "95000", currency: "GBP" },
    },
    expected: {
      field: "cost",
      from: { minor: "80000", currency: "GBP" },
      to: { minor: "95000", currency: "GBP" },
    },
  },
  {
    name: "an upper money bound",
    input: { field: "cost", toJson: { minor: "-5", currency: "EUR" } },
    expected: { field: "cost", from: null, to: { minor: "-5", currency: "EUR" } },
  },
  {
    name: "an empty money inclusion list",
    input: { field: "cost", inJson: [] },
    expected: { field: "cost", in: [] },
  },
  {
    name: "an empty money exclusion list",
    input: { field: "cost", notInJson: [] },
    expected: { field: "cost", notIn: [] },
  },
  {
    name: "a same-currency money inclusion list",
    input: {
      field: "cost",
      inJson: [
        { minor: "800", currency: "GBP" },
        { minor: "950", currency: "GBP" },
      ],
    },
    expected: {
      field: "cost",
      in: [
        { minor: "800", currency: "GBP" },
        { minor: "950", currency: "GBP" },
      ],
    },
  },
  {
    name: "a same-currency money exclusion list",
    input: {
      field: "cost",
      notInJson: [
        { minor: "800", currency: "GBP" },
        { minor: "950", currency: "GBP" },
      ],
    },
    expected: {
      field: "cost",
      notIn: [
        { minor: "800", currency: "GBP" },
        { minor: "950", currency: "GBP" },
      ],
    },
  },
  {
    name: "a reference substring",
    input: { field: "reference", contains: "rm" },
    expected: { field: "reference", contains: "rm" },
  },
])("parses $name", ({ input, expected }) => {
  expect(parseRecordListArgs(fields, { filter: [input] }, parsing).filter).toEqual([expected]);
});

it("uses the caller's employee id for isMe", () => {
  const filter = [{ field: "driver", isMe: true }];
  expect(parseRecordListArgs(fields, { filter }, parsing).filter).toEqual([
    { field: "driver", in: [parsing.employeeId] },
  ]);
});

it("matches nobody for isMe when the caller has no employee", () => {
  const filter = [{ field: "driver", isMe: true }];
  expect(parseRecordListArgs(fields, { filter }, { ...parsing, employeeId: null }).filter).toEqual([
    { field: "driver", in: [] },
  ]);
});

it.for([
  { name: "isMe false", input: { field: "driver", isMe: false } },
  { name: "contains on a number", input: { field: "distance", contains: "1" } },
  { name: "a range on text", input: { field: "reference", fromJson: "A" } },
  { name: "a range on a choice", input: { field: "status", toJson: "planned" } },
  { name: "a non-date string", input: { field: "date", equalsJson: "tomorrow" } },
  { name: "a nonexistent calendar day", input: { field: "date", equalsJson: "2026-02-30" } },
  { name: "a date in year zero", input: { field: "date", equalsJson: "0000-01-01" } },
  { name: "a range bound in year zero", input: { field: "date", fromJson: "0000-01-01" } },
  { name: "text equality with NUL", input: { field: "reference", equalsJson: "a\u0000b" } },
  { name: "a substring with NUL", input: { field: "reference", contains: "a\u0000b" } },
  { name: "text with a lone surrogate", input: { field: "reference", equalsJson: "A\uD800B" } },
  {
    name: "a substring with a lone surrogate",
    input: { field: "reference", contains: "A\uD800B" },
  },
  { name: "a string used as a number", input: { field: "distance", equalsJson: "17" } },
  {
    name: "a money range across currencies",
    input: {
      field: "cost",
      fromJson: { minor: "800", currency: "GBP" },
      toJson: { minor: "950", currency: "EUR" },
    },
  },
  {
    name: "money in an unknown currency",
    input: { field: "cost", equalsJson: { minor: "100", currency: "ZZZ" } },
  },
  {
    name: "money with a fractional minor",
    input: { field: "cost", equalsJson: { minor: "1.5", currency: "GBP" } },
  },
  {
    name: "money beyond int64",
    input: { field: "cost", fromJson: { minor: "9223372036854775808", currency: "GBP" } },
  },
  {
    name: "a money inclusion list across currencies",
    input: {
      field: "cost",
      inJson: [
        { minor: "800", currency: "GBP" },
        { minor: "950", currency: "EUR" },
      ],
    },
  },
  {
    name: "a money exclusion list across currencies",
    input: {
      field: "cost",
      notInJson: [
        { minor: "800", currency: "GBP" },
        { minor: "950", currency: "EUR" },
      ],
    },
  },
  { name: "a number used as money", input: { field: "cost", equalsJson: 18640 } },
  {
    name: "money with a number minor",
    input: { field: "cost", equalsJson: { minor: 1, currency: "GBP" } },
  },
  { name: "contains on money", input: { field: "cost", contains: "186" } },
  { name: "an unknown choice option", input: { field: "status", inJson: ["planned", "late"] } },
  { name: "a malformed employee id", input: { field: "driver", equalsJson: "Sam" } },
  { name: "an id the link target rejects", input: { field: "truck", equalsJson: "truck-1" } },
  { name: "a filter with no operator", input: { field: "reference", contains: null } },
  {
    name: "more than 100 values in notIn",
    input: { field: "status", notInJson: Array<string>(101).fill("planned") },
  },
  {
    name: "an unknown choice option in notIn",
    input: { field: "status", notInJson: ["planned", "late"] },
  },
  { name: "a malformed employee id in notIn", input: { field: "driver", notInJson: ["Sam"] } },
  {
    name: "an id the link target rejects in notIn",
    input: { field: "truck", notInJson: ["truck-1"] },
  },
  {
    name: "notIn with in",
    input: { field: "status", notInJson: ["planned"], inJson: ["planned"] },
  },
  {
    name: "notIn with equals",
    input: { field: "status", notInJson: ["planned"], equalsJson: "planned" },
  },
  {
    name: "notIn with contains",
    input: { field: "reference", notInJson: ["A"], contains: "A" },
  },
  { name: "a notIn filter with no operator", input: { field: "reference", notInJson: null } },
  {
    name: "two operators in one filter",
    input: { field: "reference", contains: "A", isEmpty: false },
  },
])("refuses $name", ({ input }) => {
  expectRefusal({ filter: [input] }, { field: `filter.${input.field}`, code: "invalid" });
});

it.for([
  { name: "NUL", titleContains: "a\u0000b" },
  { name: "a lone surrogate", titleContains: "A\uD800B" },
])("refuses $name in a title search", ({ titleContains }) => {
  expectRefusal({ titleContains }, { field: "titleContains", code: "invalid" });
});

it("trims a search and keeps its internal whitespace", () => {
  expect(parseRecordListArgs(fields, { search: "  urgent\t delivery  " }, parsing).search).toBe(
    "urgent\t delivery",
  );
});

it.for([undefined, null, "", "   ", "\t\n"])("leaves no search for %j", (search) => {
  expect(parseRecordListArgs(fields, { search }, parsing).search).toBeUndefined();
});

it("keeps a search alongside a filter and a title search", () => {
  const args = parseRecordListArgs(
    fields,
    {
      search: "  urgent  ",
      filter: [{ field: "status", equalsJson: "planned" }],
      titleContains: "Job",
    },
    parsing,
  );

  expect(args.search).toBe("urgent");
  expect(args.filter).toEqual([{ field: "status", equals: "planned" }]);
  expect(args.titleContains).toBe("Job");
});

it.for([
  { name: "eleven words", search: Array<string>(11).fill("word").join(" ") },
  { name: "more than 1000 characters", search: "a".repeat(1001) },
  { name: "NUL", search: "a\u0000b" },
  { name: "a lone surrogate", search: "A\uD800B" },
])("refuses $name in a search", ({ search }) => {
  expectRefusal({ search }, { field: "search", code: "invalid" });
});

it.for([
  {
    name: "ten words",
    search: Array<string>(10).fill("word").join(" "),
    expected: Array<string>(10).fill("word").join(" "),
  },
  {
    name: "1000 characters after trimming",
    search: ` ${"a".repeat(1000)} `,
    expected: "a".repeat(1000),
  },
])("accepts $name in a search", ({ search, expected }) => {
  expect(parseRecordListArgs(fields, { search }, parsing).search).toBe(expected);
});

it("refuses more than twenty filters before checking their fields", () => {
  const filter = Array.from({ length: 21 }, () => ({ field: "unknown", isEmpty: true }));
  expectRefusal({ filter }, { field: "filter", code: "too_many" });
});

it("reports every refused filter together", () => {
  const filter = [
    { field: "missing", isEmpty: true },
    { field: "reference", contains: "A" },
    { field: "status", equalsJson: "late" },
  ];
  expectRefusal(
    { filter },
    { field: "filter.missing", code: "not_filterable" },
    { field: "filter.status", code: "invalid" },
  );
});

it("reports a repeated unknown field once", () => {
  const filter = [
    { field: "missing", isEmpty: true },
    { field: "missing", isEmpty: true },
  ];

  expectRefusal({ filter }, { field: "filter.missing", code: "not_filterable" });
});

it("reports two invalid filters on the same field once", () => {
  const filter = [
    { field: "status", equalsJson: "late" },
    { field: "status", contains: "plan" },
  ];

  expectRefusal({ filter }, { field: "filter.status", code: "invalid" });
});

const fields: FieldDescription[] = [
  { name: "notes", label: "Notes", kind: "text" },
  { name: "members", label: "Members", kind: "people" },
  { name: "reference", label: "Reference", kind: "text", filterable: true },
  { name: "ready", label: "Ready", kind: "boolean", filterable: true },
  { name: "distance", label: "Distance", kind: "number", filterable: true },
  {
    name: "cost",
    label: "Cost",
    kind: "money",
    currency: "company",
    filterable: true,
    sortable: true,
  },
  { name: "date", label: "Date", kind: "date", filterable: true, sortable: true },
  { name: "createdAt", label: "Created", kind: "datetime", sortable: true },
  { name: "driver", label: "Driver", kind: "person", filterable: true },
  { name: "truck", label: "Truck", kind: "link", to: "acme.fleet.Truck", filterable: true },
  { name: "labels", label: "Labels", kind: "labels", filterable: true },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [{ id: "planned", label: "Planned" }],
    filterable: true,
  },
];

const parsing = {
  employeeId: "00000000-0000-4000-8000-000000000002",
  canonicalId: (recordType: string, id: string) =>
    recordType === "acme.fleet.Truck" ? parseUuid(id) : null,
};

function expectRefusal(input: RecordListInput, ...fieldErrors: FieldError[]) {
  expect(() => parseRecordListArgs(fields, input, parsing)).toThrow(
    expect.objectContaining({ name: "ApplicationError", code: "INVALID_INPUT", fieldErrors }),
  );
}
