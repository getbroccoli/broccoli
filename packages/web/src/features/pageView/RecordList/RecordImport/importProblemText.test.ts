import { expect, it } from "vitest";

import { importProblemText } from "./importProblemText";

const labels = { status: "Status", points: "Points" };

it("names the field and the cell it could not read", () => {
  expect(importProblemText({ field: "status", code: "UNKNOWN_OPTION", text: "Lost" }, labels)).toBe(
    "No status “Lost”",
  );
  expect(importProblemText({ field: "points", code: "INVALID_NUMBER", text: "lots" }, labels)).toBe(
    "Points: “lots” isn’t a number",
  );
});

it("says how to write a date it cannot read", () => {
  expect(
    importProblemText(
      { field: "bought", code: "INVALID_DATE", text: "05/01/2026" },
      { bought: "Bought" },
    ),
  ).toBe("Bought: can’t read the date “05/01/2026”. Write it like 2026-01-31");
});

it("says an amount is in another currency", () => {
  expect(
    importProblemText(
      { field: "cost", code: "INVALID_CURRENCY", text: "12 EUR" },
      { cost: "Cost" },
    ),
  ).toBe("Cost: “12 EUR” is in another currency");
});

it("names a linked record no title matches or several do, and a person no email matches", () => {
  const asset = (code: "LINKED_RECORD_NOT_FOUND" | "LINKED_RECORD_AMBIGUOUS") =>
    importProblemText({ field: "asset", code, text: "Dell XPS 15" }, { asset: "Asset" });

  expect(asset("LINKED_RECORD_NOT_FOUND")).toBe("No asset “Dell XPS 15”");
  expect(asset("LINKED_RECORD_AMBIGUOUS")).toBe("More than one asset “Dell XPS 15”");
  expect(
    importProblemText(
      { field: "holder", code: "PERSON_NOT_FOUND", text: "m.jones@acme.co.uk" },
      {},
    ),
  ).toBe("Nobody with this email");
});

it("says a new linked record was not added, and why when its record type said", () => {
  const refused = (text: string) =>
    importProblemText({ field: "asset", code: "LINKED_RECORD_REFUSED", text }, { asset: "Asset" });

  expect(refused("Name needs 1 to 100 characters.")).toBe(
    "New asset not added: Name needs 1 to 100 characters",
  );
  expect(refused("")).toBe("New asset not added");
});

it("says a required field is empty", () => {
  expect(
    importProblemText({ field: "status", code: "REQUIRED_VALUE_MISSING", text: "" }, labels),
  ).toBe("Status is empty");
});

it("shows the record type's own refusal without its full stop", () => {
  expect(
    importProblemText(
      { field: null, code: "RECORD_REFUSED", text: "Another item has this reference." },
      labels,
    ),
  ).toBe("Another item has this reference");
});

it("says a row failed when the record type gave no reason", () => {
  expect(importProblemText({ field: null, code: "RECORD_REFUSED", text: "" }, labels)).toBe(
    "Couldn’t create this row",
  );
});

it("says a created row lost its custom fields, and why when the record type said", () => {
  const lost = (text: string) =>
    importProblemText({ field: null, code: "CUSTOM_FIELDS_NOT_SAVED", text }, labels);

  expect(lost("No access.")).toBe("Created without its custom fields: No access");
  expect(lost("")).toBe("Created without its custom fields");
});

it("names the custom field whose value can't be saved, and why when it is known", () => {
  const refused = (text: string) =>
    importProblemText(
      { field: "supplier", code: "CUSTOM_FIELD_REFUSED", text },
      { supplier: "Supplier" },
    );

  expect(refused("Use at most 1000 characters.")).toBe("Supplier: Use at most 1000 characters");
  expect(refused("")).toBe("Supplier: can’t save this value");
});
