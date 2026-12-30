import { expect, it } from "vitest";

import { CREATED_BY, type ListField } from "../listField";
import { withOwnColumns } from "./ownCells";

it("puts a screen's own column before the field it names, or last", () => {
  const columns = withOwnColumns(
    [field("name"), field("total")],
    [
      { name: "waitingFor", label: "Waiting for", before: "total" },
      { name: "paidTo", label: "Paid to" },
    ],
  );

  expect(columns.map(({ name }) => name)).toEqual(["name", "waitingFor", "total", "paidTo"]);
});

const field = (name: string): ListField => ({ ...CREATED_BY, name, label: name });
