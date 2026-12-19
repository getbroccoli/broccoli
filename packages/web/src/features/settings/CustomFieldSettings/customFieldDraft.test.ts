import { expect, it } from "vitest";

import {
  canSave,
  canSaveNew,
  customFieldCreateInput,
  customFieldDraftOf,
  customFieldUpdateInput,
  drawerSaveSteps,
  NEW_CUSTOM_FIELD_DRAFT,
  restoreSteps,
} from "./customFieldDraft";

it("starts editing from the saved field", () => {
  expect(customFieldDraftOf(saved)).toEqual({
    type: "CHOICE",
    label: "T-shirt size",
    position: 70,
    inList: true,
    active: true,
    sensitive: false,
    profiles: {},
    options: [
      { id: "s", label: "S", active: true },
      { id: "m", label: "M", active: true },
    ],
    shownWhen: null,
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

it("saves a rule only once it ticks a value", () => {
  const draft = { ...newDraft, shownWhen: { field: "custom.rightToWork", values: [] } };

  expect(canSave(draft, { saved: false, changes: 1 })).toBe(false);
  expect(canSave({ ...draft, shownWhen: rightToWorkVisa }, { saved: false, changes: 1 })).toBe(
    true,
  );
  expect(canSave(draft, { saved: true, changes: 1 })).toBe(false);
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

it("sends sensitive only when it changed", () => {
  const draft = customFieldDraftOf(saved);

  expect(customFieldUpdateInput(saved, { ...draft, sensitive: true })).toEqual({
    id: saved.id,
    sensitive: true,
  });
  expect(customFieldUpdateInput(saved, { ...draft, label: "Size" })).toEqual({
    id: saved.id,
    label: "Size",
  });
  expect(customFieldCreateInput("employee", { ...newDraft, sensitive: true })).toEqual({
    recordType: "employee",
    type: "TEXT",
    label: "Customer",
    inList: false,
    sensitive: true,
  });
});

it("creates a field shown only for the values its rule ticks", () => {
  const draft = { ...newDraft, shownWhen: rightToWorkVisa };

  expect(customFieldCreateInput("employee", draft)).toMatchObject({ shownWhen: rightToWorkVisa });
});

it("updates the rule when its values change, and clears it with null", () => {
  const ruled = { ...saved, shownWhen: rightToWorkVisa };
  const draft = customFieldDraftOf(ruled);
  const widened = { field: "custom.rightToWork", values: ["visa", "settled"] };

  expect(customFieldUpdateInput(ruled, draft)).toBeNull();
  expect(customFieldUpdateInput(ruled, { ...draft, shownWhen: widened })).toEqual({
    id: saved.id,
    shownWhen: widened,
  });
  expect(customFieldUpdateInput(ruled, { ...draft, shownWhen: null })).toEqual({
    id: saved.id,
    shownWhen: null,
  });
});

it("sends a cached rule's new values without the cache's type name", () => {
  const cached = { ...saved, shownWhen: { __typename: "FieldShownWhen", ...rightToWorkVisa } };
  const draft = customFieldDraftOf(cached);
  const shownWhen = draft.shownWhen && { ...draft.shownWhen, values: ["visa", "settled"] };

  expect(customFieldUpdateInput(cached, { ...draft, shownWhen })).toEqual({
    id: saved.id,
    shownWhen: { field: "custom.rightToWork", values: ["visa", "settled"] },
  });
});

it("orders saves so profiles lose the field before it stops being sensitive", () => {
  const field = { ...saved, sensitive: true };
  const profiles = { EMPLOYEE: { view: true, edit: false } };
  const draft = { ...customFieldDraftOf(field, profiles), sensitive: false };

  expect(drawerSaveSteps({ field, profiles }, draft)).toEqual([
    { kind: "profile", key: "EMPLOYEE", choice: { view: false, edit: false } },
    { kind: "field" },
  ]);
});

it("saves a new sensitive field before profiles name it", () => {
  const draft = {
    ...newDraft,
    sensitive: true,
    profiles: { EMPLOYEE: { view: true, edit: true } },
  };

  expect(drawerSaveSteps(null, draft)).toEqual([
    { kind: "field" },
    { kind: "profile", key: "EMPLOYEE", choice: { view: true, edit: true } },
  ]);
});

it("puts back the saved choices of the profiles already saved, last first", () => {
  const profiles = { HR: { view: true, edit: true }, EMPLOYEE: { view: true, edit: false } };
  const done = [
    { kind: "profile" as const, key: "HR", choice: { view: false, edit: false } },
    { kind: "profile" as const, key: "EMPLOYEE", choice: { view: false, edit: false } },
  ];

  expect(restoreSteps(done, profiles)).toEqual([
    { kind: "profile", key: "EMPLOYEE", choice: { view: true, edit: false } },
    { kind: "profile", key: "HR", choice: { view: true, edit: true } },
  ]);
});

it("restores no field step, and a profile saved without a choice to none", () => {
  const done = [
    { kind: "field" as const },
    { kind: "profile" as const, key: "HR", choice: { view: true, edit: false } },
  ];

  expect(restoreSteps(done, {})).toEqual([
    { kind: "profile", key: "HR", choice: { view: false, edit: false } },
  ]);
});

const newDraft = {
  type: "TEXT",
  label: "Customer",
  position: null,
  inList: false,
  active: true,
  sensitive: false,
  profiles: {},
  options: [],
  shownWhen: null,
};

const rightToWorkVisa = { field: "custom.rightToWork", values: ["visa"] };

const saved = {
  id: "custom.tShirtSize",
  type: "CHOICE",
  label: "T-shirt size",
  position: 70,
  inList: true,
  active: true,
  sensitive: false,
  options: [
    { id: "s", label: "S", active: true },
    { id: "m", label: "M", active: true },
  ],
};
