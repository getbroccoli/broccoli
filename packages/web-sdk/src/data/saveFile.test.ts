import { expect, it } from "vitest";

import { filenameOf } from "./saveFile";

it.for<{ header: string | null; name: string | null }>([
  { header: 'attachment; filename="items.csv"', name: "items.csv" },
  { header: "attachment; filename=items.csv", name: "items.csv" },
  { header: "attachment", name: null },
  { header: null, name: null },
])("reads the export filename from $header", ({ header, name }) => {
  expect(filenameOf(header)).toBe(name);
});
