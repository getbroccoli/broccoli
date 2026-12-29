import { expect, it } from "vitest";
import type { FieldDescription } from "@getbroccoli/sdk/records";

import { fieldProblem } from "./fieldProblem";

const reachable = () => true;
const stage = {
  name: "stage",
  label: "Stage",
  kind: "choice",
  options: [{ id: "planned", label: "Planned" }],
} as const;

it.for<{ field: FieldDescription; problem: string }>([
  {
    field: { name: "reference", label: "Reference", kind: "text", to: "acme.fleet.Truck" },
    problem: "has to, which only a link field has",
  },
  {
    field: { name: "members", label: "Members", kind: "people", to: "acme.fleet.Truck" },
    problem: "has to, which only a link field has",
  },
  {
    field: { name: "driver", label: "Driver", kind: "person", sortable: true },
    problem: "is sortable, which a person or link field cannot be",
  },
  {
    field: { name: "truck", label: "Truck", kind: "link", to: "acme.fleet.Truck", sortable: true },
    problem: "is sortable, which a person or link field cannot be",
  },
  {
    field: { name: "notes", label: "Notes", kind: "markdown", sortable: true },
    problem: "is sortable, which a Markdown or people field cannot be",
  },
  {
    field: { name: "notes", label: "Notes", kind: "markdown", filterable: true },
    problem: "is filterable, which a Markdown or people field cannot be",
  },
  {
    field: { name: "members", label: "Members", kind: "people", sortable: true },
    problem: "is sortable, which a Markdown or people field cannot be",
  },
  {
    field: { name: "members", label: "Members", kind: "people", filterable: true },
    problem: "is filterable, which a Markdown or people field cannot be",
  },
  {
    field: { name: "date", label: "Date", kind: "date", options: stage.options },
    problem: "has options, which only a choice field has",
  },
  {
    field: { name: "members", label: "Members", kind: "people", options: stage.options },
    problem: "has options, which only a choice field has",
  },
  {
    field: { name: "stage", label: "Stage", kind: "choice", required: true },
    problem: "is required, which needs options",
  },
  {
    field: { name: "notes", label: "Notes", kind: "text", default: "None" },
    problem: "has a default, which only a choice field has",
  },
  {
    field: { ...stage, default: "active" },
    problem: "has default active, which is not one of its option ids",
  },
  {
    field: { name: "amount", label: "Amount", kind: "number", maxLength: 20 },
    problem: "has maxLength, which only a text or markdown field has",
  },
  {
    field: { name: "notes", label: "Notes", kind: "text", maxLength: 0 },
    problem: "has maxLength 0, which is not a whole number above 0",
  },
  {
    field: { name: "amount", label: "Amount", kind: "money", integer: true },
    problem: "has integer, which only a number field has",
  },
  {
    field: { name: "notes", label: "Notes", kind: "text", min: 1 },
    problem: "has min or max, which only a number or money field has",
  },
  {
    field: { name: "amount", label: "Amount", kind: "money", min: 0.5 },
    problem: "has a limit which is not a whole number",
  },
  {
    field: { name: "amount", label: "Amount", kind: "number", min: 2, max: 1 },
    problem: "has min 2, which is above its max 1",
  },
  {
    field: { name: "amount", label: "Amount", kind: "text", currency: "GBP" },
    problem: "has currency, which only a number or money field has",
  },
  {
    field: { name: "amount", label: "Amount", kind: "number", currency: "pounds" },
    problem: "has currency pounds, which is not three uppercase letters",
  },
  {
    field: { name: "cost", label: "Cost", kind: "money", currency: "XYZ" },
    problem: "has currency XYZ, which is not a supported currency",
  },
  {
    field: { name: "cost", label: "Cost", kind: "money", filterable: true, groupable: true },
    problem: "is groupable, which only a filterable choice, person or boolean field can be",
  },
  {
    field: { name: "createdAt", label: "Created", kind: "datetime", filterable: true },
    problem: "is filterable, which a date-time field cannot be",
  },
  {
    field: { name: "createdAt", label: "Created", kind: "datetime", groupable: true },
    problem: "is groupable, which only a filterable choice, person or boolean field can be",
  },
  {
    field: { name: "createdAt", label: "Created", kind: "datetime", required: true },
    problem: "is required, which a date-time field cannot be",
  },
  {
    field: {
      name: "createdAt",
      label: "Created",
      kind: "datetime",
      default: "2026-12-15T14:32:00.000Z",
    },
    problem: "has a default, which only a choice field has",
  },
  {
    field: { name: "createdAt", label: "Created", kind: "datetime", options: stage.options },
    problem: "has options, which only a choice field has",
  },
  {
    field: { name: "createdAt", label: "Created", kind: "datetime", currency: "GBP" },
    problem: "has currency, which only a number or money field has",
  },
  {
    field: {
      name: "createdAt",
      label: "Created",
      kind: "datetime",
      to: "acme.fleet.Truck",
    },
    problem: "has to, which only a link field has",
  },
  {
    field: { name: "notes", label: "Notes", kind: "text", pastTone: "NEGATIVE" },
    problem: "has pastTone, which only a date field has",
  },
  {
    field: {
      name: "due",
      label: "Due",
      kind: "date",
      pastTone: "POSITIVE",
    } as unknown as FieldDescription,
    problem: "has pastTone POSITIVE, which is not NEGATIVE",
  },
  {
    field: {
      ...stage,
      options: [{ id: "planned", label: "Planned", icon: "laptop" }],
    },
    problem: "has option planned with icon laptop, which is not a Phosphor name",
  },
])("refuses the $field.kind field $field.name: $problem", ({ field, problem }) => {
  expect(fieldProblem(field, reachable)).toBe(problem);
});

it.for<FieldDescription>([
  { name: "members", label: "Members", kind: "people" },
  { ...stage, default: "planned" },
  { name: "amount", label: "Amount", kind: "number", currency: "GBP" },
  { name: "amount", label: "Amount", kind: "number", currency: "XYZ" },
  { name: "cost", label: "Cost", kind: "money", currency: "company" },
  { name: "cost", label: "Cost", kind: "money", currency: "GBP" },
  { name: "cost", label: "Cost", kind: "money", filterable: true, sortable: true },
  {
    ...stage,
    options: [{ id: "planned", label: "Planned", tone: "PENDING" }],
  },
  { name: "createdAt", label: "Created", kind: "datetime" },
  { name: "createdAt", label: "Created", kind: "datetime", sortable: true },
  { name: "due", label: "Due", kind: "date", pastTone: "NEGATIVE" },
  {
    ...stage,
    options: [{ id: "planned", label: "Planned", icon: "Laptop" }],
  },
])("accepts the $kind field $name", (field) => {
  expect(fieldProblem(field, reachable)).toBeNull();
});

it.for<FieldDescription>([
  { name: "amount", label: "Amount", kind: "number", searchable: true },
  { name: "cost", label: "Cost", kind: "money", searchable: true },
  { name: "date", label: "Date", kind: "date", searchable: true },
  { name: "createdAt", label: "Created", kind: "datetime", searchable: true },
  { name: "done", label: "Done", kind: "boolean", searchable: true },
  { ...stage, searchable: true },
  { name: "driver", label: "Driver", kind: "person", searchable: true },
  { name: "members", label: "Members", kind: "people", searchable: true },
  { name: "truck", label: "Truck", kind: "link", to: "acme.fleet.Truck", searchable: true },
  { name: "labels", label: "Labels", kind: "labels", searchable: true },
])("refuses the searchable $kind field $name", (field) => {
  expect(fieldProblem(field, reachable)).toBe(
    "is searchable, which only a text or markdown field can be",
  );
});

it.for<FieldDescription>([
  { name: "reference", label: "Reference", kind: "text", searchable: true },
  { name: "notes", label: "Notes", kind: "markdown", searchable: true },
])("accepts the searchable $kind field $name", (field) => {
  expect(fieldProblem(field, reachable)).toBeNull();
});

it.for<FieldDescription>([
  { name: "reference", label: "Reference", kind: "text", filterable: true, groupable: true },
  { name: "members", label: "Members", kind: "people", groupable: true },
  { ...stage, filterable: false, groupable: true },
])("refuses to group the $kind field $name", (field) => {
  expect(fieldProblem(field, reachable)).not.toBeNull();
});

it.for<FieldDescription>([
  { ...stage, filterable: true, groupable: true },
  { name: "driver", label: "Driver", kind: "person", filterable: true, groupable: true },
  { name: "done", label: "Done", kind: "boolean", filterable: true, groupable: true },
])("accepts grouping by the filterable $kind field", (field) => {
  expect(fieldProblem(field, reachable)).toBeNull();
});
