import { expect, it } from "vitest";

import { assetCountText, drawerSubtitle, fieldSubtitle, fieldsForCategory } from "./categoryFields";

const VEHICLE = "8a0b971d-8385-4989-a76d-892ae705c736";
const OTHER = "de55c6a6-464b-4258-a4a4-ab26e91b1b43";

const FIELDS = [
  { name: "title", label: "Asset", shownWhen: null },
  {
    name: "inventory.operatingSystem",
    label: "Operating system",
    shownWhen: { field: "category", values: ["c644eef3-1679-48eb-83f7-9baf79e9a004"] },
  },
  {
    name: "inventory.vin",
    label: "VIN",
    shownWhen: { field: "category", values: [VEHICLE] },
  },
  {
    name: "custom.motDue",
    label: "MOT due",
    shownWhen: { field: "category", values: [VEHICLE] },
  },
  {
    name: "inventory.registration",
    label: "Registration",
    shownWhen: { field: "status", values: ["ASSIGNED"] },
  },
];

it("keeps the fields shown for the category and names where each comes from", () => {
  expect(fieldsForCategory(FIELDS, VEHICLE)).toEqual([
    { name: "inventory.vin", label: "VIN", source: "Inventory" },
    { name: "custom.motDue", label: "MOT due", source: "Custom field" },
  ]);
  expect(fieldsForCategory(FIELDS, OTHER)).toEqual([]);
});

it("reads a category's fields as one line, or none", () => {
  expect(fieldSubtitle(["Operating system"])).toBe("Fields: Operating system");
  expect(fieldSubtitle(["Type", "Size"])).toBe("Fields: Type, Size");
  expect(fieldSubtitle([])).toBe("No own fields");
});

it("counts one asset differently from many", () => {
  expect(assetCountText(1)).toBe("1 asset");
  expect(assetCountText(21)).toBe("21 assets");
  expect(drawerSubtitle(2)).toBe("Category · 2 assets");
  expect(drawerSubtitle(1)).toBe("Category · 1 asset");
  expect(drawerSubtitle(null)).toBe("Category");
});
