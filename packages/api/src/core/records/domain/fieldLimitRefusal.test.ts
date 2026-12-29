import type { FieldDescription } from "@getbroccoli/sdk/records";
import { expect, test } from "vitest";

import { fieldLimitRefusal } from "./fieldLimitRefusal";

test.for<{ field: FieldDescription; value: unknown; code: string; message: string }>([
  {
    field: { name: "name", label: "Name", kind: "text", maxLength: 5 },
    value: "Laptop",
    code: "too_long",
    message: "Name can have at most 5 characters.",
  },
  {
    field: { name: "notes", label: "Notes", kind: "markdown" },
    value: "a".repeat(20_001),
    code: "too_long",
    message: "Notes can have at most 20,000 characters.",
  },
  {
    field: { name: "points", label: "Points", kind: "number", min: 0, max: 1000, integer: true },
    value: 1.5,
    code: "invalid",
    message: "Points must be a whole number from 0 to 1000.",
  },
  {
    field: { name: "rate", label: "Rate", kind: "number", min: 0, max: 1 },
    value: 1.5,
    code: "invalid",
    message: "Rate must be from 0 to 1.",
  },
  {
    field: { name: "seats", label: "Seats", kind: "number", max: 10, integer: true },
    value: 11,
    code: "invalid",
    message: "Seats must be a whole number, 10 or less.",
  },
  {
    field: { name: "price", label: "Price", kind: "money", min: 0 },
    value: { minor: "-1", currency: "GBP" },
    code: "invalid",
    message: "Price must be 0 or more.",
  },
])("refuses a value past its limit: $message", ({ field, value, code, message }) => {
  expect(fieldLimitRefusal(field, value)).toEqual({ field: field.name, code, message });
});

test.for<{ field: FieldDescription; value: unknown }>([
  { field: { name: "name", label: "Name", kind: "text", maxLength: 6 }, value: "Laptop" },
  { field: { name: "points", label: "Points", kind: "number", min: 0, max: 5 }, value: 5 },
  { field: { name: "points", label: "Points", kind: "number", min: 0 }, value: null },
  {
    field: { name: "price", label: "Price", kind: "money", max: 10 },
    value: { minor: "1000", currency: "GBP" },
  },
  {
    // Yen has no smaller unit, so 1,000 minor units are 1,000 yen.
    field: { name: "price", label: "Price", kind: "money", max: 1000 },
    value: { minor: "1000", currency: "JPY" },
  },
])("takes $value within the limits of $field", ({ field, value }) => {
  expect(fieldLimitRefusal(field, value)).toBeNull();
});
