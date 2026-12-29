import { expect, it } from "vitest";

import { searchHintOf, type SearchHintField } from "./searchHintOf";

it("names the title and a searchable field", () => {
  const fields: SearchHintField[] = [
    { name: "reference", label: "Reference" },
    { name: "notes", label: "Notes", searchable: true },
  ];

  expect(searchHintOf(fields, "reference")).toBe("Reference, notes · every word");
});

it("names the title and each searchable field in port order", () => {
  const fields: SearchHintField[] = [
    { name: "title", label: "Title" },
    { name: "status", label: "Status" },
    { name: "description", label: "Description", searchable: true },
    { name: "key", label: "Key", searchable: true },
  ];

  expect(searchHintOf(fields, "title")).toBe("Title, description and key · every word");
});

it("does not repeat a searchable title field", () => {
  const fields: SearchHintField[] = [
    { name: "reference", label: "Reference", searchable: true },
    { name: "notes", label: "Notes", searchable: true },
  ];

  expect(searchHintOf(fields, "reference")).toBe("Reference, notes · every word");
});

it("names only the title when no other field is searchable", () => {
  const fields: SearchHintField[] = [{ name: "reference", label: "Reference" }];

  expect(searchHintOf(fields, "reference")).toBe("Reference · every word");
});

it.for([undefined, "missing"])("returns undefined when %j names no title field", (titleField) => {
  const fields: SearchHintField[] = [
    { name: "reference", label: "Reference" },
    { name: "notes", label: "Notes", searchable: true },
  ];

  expect(searchHintOf(fields, titleField)).toBeUndefined();
});
