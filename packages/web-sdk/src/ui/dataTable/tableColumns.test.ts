import { expect, it } from "vitest";

import { arrangeColumns, columnsStorageKey, parseColumnsState } from "./tableColumns";

it("shows all columns in their given order without saved state", () => {
  const columns = arrangeColumns(["name", "email", "department"], undefined);

  expect(columns).toEqual([
    { id: "name", visible: true },
    { id: "email", visible: true },
    { id: "department", visible: true },
  ]);
});

it("keeps the pinned column first", () => {
  const columns = arrangeColumns(["name", "email"], {
    order: ["email", "name"],
    hidden: [],
  });

  expect(columns[0]?.id).toBe("name");
});

it("keeps the pinned column visible", () => {
  const columns = arrangeColumns(["name", "email"], {
    order: ["name", "email"],
    hidden: ["name"],
  });

  expect(columns[0]).toEqual({ id: "name", visible: true });
});

it("uses the saved column order", () => {
  const columns = arrangeColumns(["name", "email", "department"], {
    order: ["name", "department", "email"],
    hidden: [],
  });

  expect(columns.map(({ id }) => id)).toEqual(["name", "department", "email"]);
});

it("hides columns marked hidden in the saved state", () => {
  const columns = arrangeColumns(["name", "email", "department"], {
    order: ["name", "email", "department"],
    hidden: ["email"],
  });

  expect(columns).toEqual([
    { id: "name", visible: true },
    { id: "email", visible: false },
    { id: "department", visible: true },
  ]);
});

it("appends columns missing from the saved order as visible", () => {
  const columns = arrangeColumns(["name", "department", "email", "location"], {
    order: ["name", "email"],
    hidden: ["department"],
  });

  expect(columns).toEqual([
    { id: "name", visible: true },
    { id: "email", visible: true },
    { id: "department", visible: true },
    { id: "location", visible: true },
  ]);
});

it("drops saved ids for columns that are gone", () => {
  const columns = arrangeColumns(["name", "email"], {
    order: ["name", "department", "email"],
    hidden: ["department"],
  });

  expect(columns).toEqual([
    { id: "name", visible: true },
    { id: "email", visible: true },
  ]);
});

it("keeps the first non-pinned column in saved order visible when all are hidden", () => {
  const columns = arrangeColumns(["name", "email", "department"], {
    order: ["name", "department", "email"],
    hidden: ["email", "department"],
  });

  expect(columns).toEqual([
    { id: "name", visible: true },
    { id: "department", visible: true },
    { id: "email", visible: false },
  ]);
});

it("reads valid saved column state", () => {
  const state = parseColumnsState('{"order":["name","email"],"hidden":["email"]}');

  expect(state).toEqual({ order: ["name", "email"], hidden: ["email"] });
});

it("returns undefined when there is no saved column state", () => {
  expect(parseColumnsState(null)).toBeUndefined();
});

it("returns undefined for malformed column state JSON", () => {
  expect(parseColumnsState("{")).toBeUndefined();
});

it.each([
  "null",
  '{"order":[]}',
  '{"hidden":[]}',
  '{"order":"name","hidden":[]}',
  '{"order":[],"hidden":"email"}',
  '{"order":[1],"hidden":[]}',
  '{"order":[],"hidden":[1]}',
])("returns undefined for column state with the wrong shape %s", (raw) => {
  expect(parseColumnsState(raw)).toBeUndefined();
});

it("keys saved columns by user and table", () => {
  const key = columnsStorageKey("user-1", "people");

  expect(key).toBe("broccoli:table:user-1:people:columns");
});
