import { expect, it } from "vitest";

import {
  canSaveNew,
  customFieldCreateInput,
  customFieldDraftOf,
  customFieldUpdateInput,
  NEW_CUSTOM_FIELD_DRAFT,
} from "./customFieldDraft";

it("starts editing from the saved field", () => {
  expect(customFieldDraftOf(saved)).toEqual({
    type: "CHOICE",
    label: "T-shirt size",
    position: 70,
    inList: true,
    active: true,
    options: [
      { id: "s", label: "S", active: true },
      { id: "m", label: "M", active: true },
    ],
  });
});

it("creates a choice with its option labels in order", () => {
  const draft = {
    ...newDraft,
    type: "CHOICE",
    label: "T-shirt size",
    inList: true,
    options: [
      { id: null, label: "S", active: true },
      { id: null, label: "M", active: true },
    ],
  };

  expect(customFieldCreateInput("employee", draft)).toEqual({
    recordType: "employee",
    type: "CHOICE",
    label: "T-shirt size",
    inList: true,
    options: [{ label: "S" }, { label: "M" }],
  });
});

it("creates a field that is not a choice without options", () => {
  const draft = { ...newDraft, options: [{ id: null, label: "S", active: true }] };

  expect(customFieldCreateInput("task", draft)).toEqual({
    recordType: "task",
    type: "TEXT",
    label: "Customer",
    inList: false,
  });
});

it("saves a new field only once its label has more than spaces", () => {
  expect(canSaveNew({ ...NEW_CUSTOM_FIELD_DRAFT, label: "Warranty end" })).toBe(true);
  expect(canSaveNew({ ...NEW_CUSTOM_FIELD_DRAFT, label: "" })).toBe(false);
  expect(canSaveNew({ ...NEW_CUSTOM_FIELD_DRAFT, label: "  " })).toBe(false);
});

it("has no update when nothing changed but spaces around the label", () => {
  expect(
    customFieldUpdateInput(saved, { ...customFieldDraftOf(saved), label: " T-shirt size " }),
  ).toBeNull();
});

it("updates only the label, as typed", () => {
  expect(customFieldUpdateInput(saved, { ...customFieldDraftOf(saved), label: " Size " })).toEqual({
    id: saved.id,
    label: " Size ",
  });
});

it("updates only the position, list column and activity that changed", () => {
  const draft = { ...customFieldDraftOf(saved), position: 15, inList: false, active: false };

  expect(customFieldUpdateInput(saved, draft)).toEqual({
    id: saved.id,
    position: 15,
    inList: false,
    active: false,
  });
});

it("sends every option in its new order, existing ones by id and a new one without", () => {
  const draft = {
    ...customFieldDraftOf(saved),
    options: [
      { id: "m", label: "M", active: true },
      { id: "s", label: "S", active: false },
      { id: null, label: "Extra large", active: true },
    ],
  };

  expect(customFieldUpdateInput(saved, draft)).toEqual({
    id: saved.id,
    options: [
      { id: "m", label: "M", active: true },
      { id: "s", label: "S", active: false },
      { label: "Extra large", active: true },
    ],
  });
});

const newDraft = {
  type: "TEXT",
  label: "Customer",
  position: null,
  inList: false,
  active: true,
  options: [],
};

const saved = {
  id: "custom.tShirtSize",
  type: "CHOICE",
  label: "T-shirt size",
  position: 70,
  inList: true,
  active: true,
  options: [
    { id: "s", label: "S", active: true },
    { id: "m", label: "M", active: true },
  ],
};
