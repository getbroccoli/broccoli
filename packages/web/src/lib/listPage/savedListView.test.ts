import { expect, it } from "vitest";

import { listViewToSave, shouldRestoreListView } from "./savedListView";

it.each(["", "?"])(
  "restores the saved view for a query string without parameters (%j)",
  (rawSearch) => {
    expect(shouldRestoreListView(rawSearch)).toBe(true);
  },
);

it.each(["?sort=name", "?q=", "?after=abc", "?filter[0][field]=x"])(
  "keeps the explicit URL view for %s",
  (rawSearch) => {
    expect(shouldRestoreListView(rawSearch)).toBe(false);
  },
);

it("drops the pagination cursor from the saved view", () => {
  const saved = listViewToSave({ q: "Avery", after: "cursor" }, {});

  expect(saved).toStrictEqual({ q: "Avery" });
});

it.each([
  { empty: "undefined", search: { department: undefined } },
  { empty: "an empty string", search: { department: "" } },
  { empty: "an empty array", search: { filter: [] } },
])("drops $empty from the saved view", ({ search }) => {
  const saved = listViewToSave({ q: "Avery", ...search }, {});

  expect(saved).toStrictEqual({ q: "Avery" });
});

it("keeps an emptied chip row when it is a choice", () => {
  const saved = listViewToSave({ view: "mine", chips: [] }, {}, ["chips"]);

  expect(saved).toStrictEqual({ view: "mine", chips: [] });
});

it("drops values equal to their defaults", () => {
  const saved = listViewToSave({ sort: "name", dir: "desc" }, { sort: "name", dir: "asc" });

  expect(saved).toStrictEqual({ dir: "desc" });
});

it("returns undefined when the view matches the defaults", () => {
  const saved = listViewToSave({ sort: "name", dir: "asc" }, { sort: "name", dir: "asc" });

  expect(saved).toBeUndefined();
});

it("returns undefined when the cursor is the only parameter", () => {
  const saved = listViewToSave({ after: "cursor" }, {});

  expect(saved).toBeUndefined();
});

it.each([
  { key: "q", value: "Avery" },
  { key: "sort", value: "email" },
  { key: "dir", value: "desc" },
  { key: "department", value: "sales" },
  { key: "filter", value: [{ field: "department", operator: "isAnyOf", value: ["sales"] }] },
  { key: "category", value: "contracts" },
  { key: "check", value: "missing-email" },
])("keeps the $key parameter in the saved view", ({ key, value }) => {
  const saved = listViewToSave({ [key]: value }, {});

  expect(saved).toStrictEqual({ [key]: value });
});
