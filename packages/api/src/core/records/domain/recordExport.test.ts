import { expect, it } from "vitest";
import type { FieldError } from "@getbroccoli/sdk";
import type { FieldDescription, HistoryAuthor } from "@getbroccoli/sdk/records";

import {
  RECORD_EXPORT_CREATED_BY,
  exportFileNameOf,
  recordExportCellsOf,
  recordExportColumnsOf,
  recordExportFieldNamesOf,
  type RecordExportLookups,
} from "./recordExport";

it.for([
  { label: "Items", fileName: "items.csv" },
  { label: "Purchase Orders", fileName: "purchase-orders.csv" },
  { label: "  Assets & Parts  ", fileName: "assets-parts.csv" },
  { label: "A -- B", fileName: "a-b.csv" },
  { label: "Line Items 2", fileName: "line-items-2.csv" },
  { label: "", fileName: "records.csv" },
  { label: "???", fileName: "records.csv" },
])("names the export file for $label as $fileName", ({ label, fileName }) => {
  expect(exportFileNameOf(label)).toBe(fileName);
});

it.for([null, undefined])("resolves every field and the creator for %j", (requested) => {
  expect(recordExportFieldNamesOf(fields, requested)).toEqual([
    ...fields.map(({ name }) => name),
    "createdBy",
  ]);
});

it("keeps requested fields in order and drops repeats", () => {
  expect(
    recordExportFieldNamesOf(fields, [
      "status",
      "reference",
      "status",
      RECORD_EXPORT_CREATED_BY,
      "reference",
    ]),
  ).toEqual(["status", "reference", "createdBy"]);
});

it("accepts 101 requested fields before dropping repeats", () => {
  expect(recordExportFieldNamesOf(fields, Array<string>(101).fill("reference"))).toEqual([
    "reference",
  ]);
});

it("refuses an empty field list", () => {
  expectRefusal([], { field: "fields", code: "invalid" });
});

it("refuses a field the port does not have", () => {
  expectRefusal(["reference", "missing"], { field: "fields", code: "invalid" });
});

it("refuses more than 101 requested fields", () => {
  expectRefusal(Array<string>(102).fill("reference"), { field: "fields", code: "too_many" });
});

it("expands a money field into its value and currency columns in order", () => {
  expect(recordExportColumnsOf(fields, ["price", "status"])).toEqual([
    { name: "price", label: "Price", field: priceField, currency: false },
    { name: "price", label: "Price currency", field: priceField, currency: true },
    { name: "status", label: "Status", field: statusField, currency: false },
  ]);
});

it("expands the company-following cost money field into value and currency columns", () => {
  expect(recordExportColumnsOf(moneyFields, ["cost"])).toEqual([
    { name: "cost", label: "Cost", field: moneyField, currency: false },
    { name: "cost", label: "Cost currency", field: moneyField, currency: true },
  ]);
});

it("describes the creator column with its label and no field", () => {
  expect(recordExportColumnsOf(fields, [RECORD_EXPORT_CREATED_BY])).toEqual([
    { name: "createdBy", label: "Created by", field: null, currency: false },
  ]);
});

it.for([null, undefined])(
  "returns every port field name once when the port has its own createdBy for %j",
  (requested) => {
    expect(recordExportFieldNamesOf(fieldsWithOwnCreator, requested)).toEqual([
      ...fieldsWithOwnCreator.map(({ name }) => name),
    ]);
  },
);

it("keeps the port's own createdBy column instead of a synthetic one", () => {
  expect(recordExportColumnsOf(fieldsWithOwnCreator, ["createdBy"])).toEqual([
    { name: "createdBy", label: "Creator", field: ownCreatorField, currency: false },
  ]);
});

it("exports the port's own createdBy value over the creator lookup", () => {
  expect(
    recordExportCellsOf(
      { id: RECORD_ID, values: { createdBy: "Port text" } },
      recordExportColumnsOf(fieldsWithOwnCreator, ["createdBy"]),
      {
        ...lookups,
        creators: new Map([[RECORD_ID, { kind: "BROCCOLI_ITSELF", id: "author-1" }]]),
      },
    ),
  ).toEqual(["Port text"]);
});

it.for<{ kind: string; values: Record<string, unknown>; columns: string[]; expected: string[] }>([
  { kind: "text", values: { reference: "I-1" }, columns: ["reference"], expected: ["I-1"] },
  {
    kind: "markdown",
    values: { notes: "**Urgent**" },
    columns: ["notes"],
    expected: ["**Urgent**"],
  },
  { kind: "number", values: { points: 0 }, columns: ["points"], expected: ["0"] },
  { kind: "date", values: { date: "2026-03-01" }, columns: ["date"], expected: ["2026-03-01"] },
  {
    kind: "datetime",
    values: { createdAt: "2026-03-01T10:15:00.000Z" },
    columns: ["createdAt"],
    expected: ["2026-03-01T10:15:00.000Z"],
  },
  { kind: "true boolean", values: { done: true }, columns: ["done"], expected: ["Yes"] },
  { kind: "false boolean", values: { done: false }, columns: ["done"], expected: ["No"] },
  { kind: "choice label", values: { status: "active" }, columns: ["status"], expected: ["Active"] },
  {
    kind: "unknown choice id",
    values: { status: "archived" },
    columns: ["status"],
    expected: ["archived"],
  },
  {
    kind: "person",
    values: { assignee: "employee-1" },
    columns: ["assignee"],
    expected: ["Sam Vale"],
  },
  {
    kind: "unreadable person",
    values: { assignee: "hidden" },
    columns: ["assignee"],
    expected: [""],
  },
  {
    kind: "people",
    values: { members: ["employee-2", "hidden", "employee-1"] },
    columns: ["members"],
    expected: ["Ben Okafor; Sam Vale"],
  },
  {
    kind: "labels",
    values: { labels: ["label-2", "hidden", "label-1"] },
    columns: ["labels"],
    expected: ["Legacy; Bug"],
  },
  { kind: "link", values: { asset: "asset-1" }, columns: ["asset"], expected: ["Pump"] },
  {
    kind: "unreadable link",
    values: { asset: "hidden" },
    columns: ["asset"],
    expected: [""],
  },
])("exports the $kind cell", ({ values, columns, expected }) => {
  expect(cellsOf(values, columns)).toEqual(expected);
});

it.for<{ name: string; amount: number | null; expected: string[] }>([
  { name: "a decimal amount", amount: 12.5, expected: ["12.5", "GBP"] },
  { name: "zero", amount: 0, expected: ["0", "GBP"] },
  { name: "no amount", amount: null, expected: ["", ""] },
])("exports money with $name as its amount then currency", ({ amount, expected }) => {
  expect(cellsOf({ price: amount }, ["price"])).toEqual(expected);
});

it("exports a money value as its decimal amount then the value's own currency", () => {
  const columns = recordExportColumnsOf(moneyFields, ["cost"]);

  expect(
    recordExportCellsOf(
      { id: RECORD_ID, values: { cost: { minor: "18640", currency: "GBP" } } },
      columns,
      lookups,
    ),
  ).toEqual(["186.40", "GBP"]);
});

it.for<{ name: string; values: Record<string, unknown>; expected: string[] }>([
  {
    name: "zero in a zero-decimal currency",
    values: { cost: { minor: "0", currency: "JPY" } },
    expected: ["0", "JPY"],
  },
  {
    name: "a negative amount with two decimals",
    values: { cost: { minor: "-5", currency: "GBP" } },
    expected: ["-0.05", "GBP"],
  },
  {
    name: "a three-decimal currency",
    values: { cost: { minor: "1234", currency: "BHD" } },
    expected: ["1.234", "BHD"],
  },
  {
    name: "a value in a currency other than the company currency",
    values: { cost: { minor: "1250", currency: "USD" } },
    expected: ["12.50", "USD"],
  },
  { name: "a null amount", values: { cost: null }, expected: ["", ""] },
  { name: "a missing amount", values: {}, expected: ["", ""] },
])("exports $name as its amount then currency", ({ values, expected }) => {
  expect(
    recordExportCellsOf(
      { id: RECORD_ID, values },
      recordExportColumnsOf(moneyFields, ["cost"]),
      lookups,
    ),
  ).toEqual(expected);
});

it.for<{ name: string; values: Record<string, unknown> }>([
  { name: "missing values", values: {} },
  {
    name: "null values",
    values: {
      reference: null,
      notes: null,
      points: null,
      price: null,
      date: null,
      createdAt: null,
      done: null,
      status: null,
      assignee: null,
      members: [],
      asset: null,
      labels: [],
    },
  },
])("exports a blank cell for $name of every kind", ({ values }) => {
  const names = fields.map(({ name }) => name);
  const columns = recordExportColumnsOf(fields, names);

  expect(cellsOf(values, names)).toEqual(Array<string>(columns.length).fill(""));
});

it.for<{
  name: string;
  author: HistoryAuthor;
  creatorEmployees?: readonly (readonly [string, string])[];
  users?: readonly (readonly [string, { name: string; email: string }])[];
  expected: string;
}>([
  {
    name: "the employee name of a signed-in user over their account name",
    author: { kind: "SIGNED_IN_USER", id: "user-1" },
    creatorEmployees: [["user-1", "Sam Vale"]],
    users: [["user-1", { name: "Sam Account", email: "sam@example.com" }]],
    expected: "Sam Vale",
  },
  {
    name: "the employee name with the connected agent suffix",
    author: { kind: "CONNECTED_AGENT", id: "user-1" },
    creatorEmployees: [["user-1", "Sam Vale"]],
    expected: "Sam Vale through their agent",
  },
  {
    name: "a trimmed account name when no employee is linked",
    author: { kind: "SIGNED_IN_USER", id: "user-1" },
    creatorEmployees: [["user-1", ""]],
    users: [["user-1", { name: "  Sam Vale  ", email: "sam@example.com" }]],
    expected: "Sam Vale",
  },
  {
    name: "the account email with the connected agent suffix when the account name is blank",
    author: { kind: "CONNECTED_AGENT", id: "user-1" },
    users: [["user-1", { name: "   ", email: "sam@example.com" }]],
    expected: "sam@example.com through their agent",
  },
  {
    name: "Someone when the employee and account are both missing",
    author: { kind: "SIGNED_IN_USER", id: "user-1" },
    expected: "Someone",
  },
  {
    name: "Someone through their agent when the employee and account are both missing",
    author: { kind: "CONNECTED_AGENT", id: "user-1" },
    expected: "Someone through their agent",
  },
])("names the creator by $name", ({ author, creatorEmployees, users, expected }) => {
  expect(creatorCellsOf(author, { creatorEmployees, users })).toEqual([expected]);
});

it.for<{ kind: HistoryAuthor["kind"]; expected: string }>([
  { kind: "BROCCOLI_ITSELF", expected: "Broccoli" },
  { kind: "SETUP_HOLDER", expected: "Setup holder" },
  { kind: "EXTERNAL_AGENT", expected: "External agent" },
  { kind: "PUBLIC_VISITOR", expected: "Public visitor" },
])("names a $kind creator as $expected", ({ kind, expected }) => {
  expect(creatorCellsOf({ kind, id: "author-1" }, {})).toEqual([expected]);
});

it("leaves the creator blank when the record has no CREATED line", () => {
  expect(
    recordExportCellsOf(
      { id: RECORD_ID, values: {} },
      recordExportColumnsOf(fields, [RECORD_EXPORT_CREATED_BY]),
      lookups,
    ),
  ).toEqual([""]);
});

const RECORD_ID = "record-1";

const fields: FieldDescription[] = [
  { name: "reference", label: "Reference", kind: "text" },
  { name: "notes", label: "Notes", kind: "markdown" },
  { name: "points", label: "Points", kind: "number" },
  { name: "price", label: "Price", kind: "number", currency: "GBP" },
  { name: "date", label: "Date", kind: "date" },
  { name: "createdAt", label: "Created", kind: "datetime" },
  { name: "done", label: "Done", kind: "boolean" },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    options: [
      { id: "planned", label: "Planned" },
      { id: "active", label: "Active" },
    ],
  },
  { name: "assignee", label: "Assignee", kind: "person" },
  { name: "members", label: "Members", kind: "people" },
  { name: "asset", label: "Asset", kind: "link", to: "acme.example.Asset" },
  { name: "labels", label: "Labels", kind: "labels" },
];

const fieldsWithOwnCreator: FieldDescription[] = [
  { name: "reference", label: "Reference", kind: "text" },
  { name: "createdBy", label: "Creator", kind: "text" },
];

const moneyFields: FieldDescription[] = [
  { name: "reference", label: "Reference", kind: "text" },
  { name: "cost", label: "Cost", kind: "money", currency: "company" },
];

const priceField = fields.find(({ name }) => name === "price")!;
const statusField = fields.find(({ name }) => name === "status")!;
const moneyField = moneyFields.find(({ name }) => name === "cost")!;
const ownCreatorField = fieldsWithOwnCreator.find(({ name }) => name === "createdBy")!;

const lookups: RecordExportLookups = {
  people: new Map([
    ["employee-1", "Sam Vale"],
    ["employee-2", "Ben Okafor"],
  ]),
  labels: new Map([
    ["label-1", "Bug"],
    ["label-2", "Legacy"],
  ]),
  links: new Map([["acme.example.Asset:asset-1", "Pump"]]),
  creators: new Map(),
  creatorEmployees: new Map(),
  users: new Map(),
};

function cellsOf(values: Readonly<Record<string, unknown>>, names: readonly string[]): string[] {
  return recordExportCellsOf(
    { id: RECORD_ID, values },
    recordExportColumnsOf(fields, names),
    lookups,
  );
}

function creatorCellsOf(
  author: HistoryAuthor,
  {
    creatorEmployees = [],
    users = [],
  }: {
    creatorEmployees?: readonly (readonly [string, string])[];
    users?: readonly (readonly [string, { name: string; email: string }])[];
  },
): string[] {
  return recordExportCellsOf(
    { id: RECORD_ID, values: {} },
    recordExportColumnsOf(fields, [RECORD_EXPORT_CREATED_BY]),
    {
      ...lookups,
      creators: new Map([[RECORD_ID, author]]),
      creatorEmployees: new Map<string, string>(creatorEmployees),
      users: new Map<string, { name: string; email: string }>(users),
    },
  );
}

function expectRefusal(requested: readonly string[], ...fieldErrors: FieldError[]) {
  expect(() => recordExportFieldNamesOf(fields, requested)).toThrow(
    expect.objectContaining({ name: "ApplicationError", code: "INVALID_INPUT", fieldErrors }),
  );
}
