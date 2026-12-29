import { expect, test } from "vitest";

import { CATEGORY, SEEDED_CATEGORIES } from "../../src/domain";

import {
  chosenManufacturers,
  manufacturerCategories,
  manufacturerKey,
  modelGroups,
  NOTHING_CHOSEN,
  pickedModels,
  withCommonModels,
} from "./setupChoices";

const { ELECTRONIC_DEVICE, OFFICE_EQUIPMENT, FURNITURE } = CATEGORY;
const DELL_TWICE = [
  manufacturerKey(ELECTRONIC_DEVICE, "Dell"),
  manufacturerKey(OFFICE_EQUIPMENT, "Dell"),
];

test("asks for manufacturers only in electronics and office equipment", () => {
  const choices = { ...NOTHING_CHOSEN, categories: [ELECTRONIC_DEVICE, FURNITURE] };

  expect(manufacturerCategories(SEEDED_CATEGORIES, choices)).toEqual([
    { id: ELECTRONIC_DEVICE, name: "Electronic device" },
  ]);
});

test("counts a manufacturer ticked in two categories once", () => {
  const choices = {
    ...NOTHING_CHOSEN,
    categories: [ELECTRONIC_DEVICE, OFFICE_EQUIPMENT],
    manufacturers: DELL_TWICE,
  };

  expect(chosenManufacturers(SEEDED_CATEGORIES, choices)).toBe(1);
});

test("groups models by manufacturer, and by category where they have no manufacturer step", () => {
  const groups = modelGroups(SEEDED_CATEGORIES, {
    ...NOTHING_CHOSEN,
    categories: [ELECTRONIC_DEVICE, OFFICE_EQUIPMENT, FURNITURE],
    manufacturers: DELL_TWICE,
  });

  expect(groups.map(({ title, models }) => [title, models.length])).toEqual([
    ["Dell", 4],
    ["Office equipment", 3],
    ["Furniture", 7],
  ]);
});

test("shows a category under the company's own name for it", () => {
  const renamed = [{ id: FURNITURE, name: "Desks and chairs" }];

  const [group] = modelGroups(renamed, { ...NOTHING_CHOSEN, categories: [FURNITURE] });

  expect(group?.title).toBe("Desks and chairs");
  expect(group?.models[0]?.categoryName).toBe("Desks and chairs");
});

test("picks only ticked models that are still offered and not in the company yet", () => {
  const choices = {
    ...NOTHING_CHOSEN,
    categories: [FURNITURE],
    models: ["Standing desk", "Bookshelf", "MacBook Pro 14"],
  };

  const picked = pickedModels(
    modelGroups(SEEDED_CATEGORIES, choices),
    choices,
    new Set(["bookshelf"]),
  );

  expect(picked).toEqual(["Standing desk"]);
});

test("leaves out a company's own category, which has no common models", () => {
  const own = { id: "camera", name: "Camera" };

  expect(withCommonModels([own, ...SEEDED_CATEGORIES])).toEqual(SEEDED_CATEGORIES);
});
