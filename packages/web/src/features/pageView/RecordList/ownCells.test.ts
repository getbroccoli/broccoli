import { expect, it } from "vitest";

import { CREATED_BY, type ListField } from "../listField";
import { exportFieldsOf, withOwnColumns } from "./ownCells";

it("offers a screen's own columns once the record type is read", () => {
  expect(withOwnColumns([field("name")], [PAID_TO, PAID]).map(({ name }) => name)).toEqual([
    "name",
    "paidTo",
    "paid",
  ]);
  expect(withOwnColumns([], [PAID_TO])).toEqual([]);
});

it("exports the fields an own column draws, and nothing for one that names none", () => {
  const fields = [field("name"), field("paidTo"), field("paid"), field("total")];

  expect(exportFieldsOf(fields, [PAID_TO, PAID])).toEqual([
    "name",
    "paidOn",
    "paymentMethod",
    "total",
  ]);
});

it.for([
  { group: "employee", fields: ["name", "total", "employee"] },
  { group: "total", fields: ["name", "total"] },
])("exports the field the rows are grouped by once: $group", ({ group, fields }) => {
  expect(exportFieldsOf([field("name"), field("total")], undefined, group)).toEqual(fields);
});

const PAID_TO = { name: "paidTo", label: "Paid to" };
const PAID = { name: "paid", label: "Paid", fields: ["paidOn", "paymentMethod"] };

const field = (name: string): ListField => ({ ...CREATED_BY, name, label: name });
