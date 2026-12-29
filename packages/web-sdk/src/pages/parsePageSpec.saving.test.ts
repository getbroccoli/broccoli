import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

const record = { recordType: "acme.fleet.Job", recordId: { $state: "/steps/board/values/jobId" } };
const listProps = { recordType: "acme.fleet.Job", columns: ["truck", "driver", "status"] };
const save = { action: "call", params: { name: "acme.fleet.save", values: {} } };
const createJob = {
  action: "createRecord",
  params: { recordType: "acme.fleet.Job", values: { $state: "/draft" } },
};
const checkState = { $bindState: "/checked" };

it("accepts saving one form field on change", () => {
  expect(appElement(savingForm(["stops"])).problem).toBeNull();
});

it("refuses saving two form fields on change", () => {
  expect(appElement(savingForm(["stops", "status"])).problem).toContain(
    "saves each change, so it holds one field",
  );
});

it("accepts saveField on a form with several fields", () => {
  const element = {
    ...form({ fields: ["stops", "status"], state: { $bindState: "/edit" } }),
    on: { change: { action: "saveField" } },
  };

  expect(appElement(element).spec?.elements.part).toMatchObject(element);
});

it("refuses saveField on a process page", () => {
  const part = { ...form(edit), on: { change: { action: "saveField" } } };

  expect(parsePageSpec({ root: "part", elements: { part } }, { kind: "process" }).problem).toBe(
    "element part runs action saveField, which pages do not offer.",
  );
});

it("refuses saveField on a button press", () => {
  const button = {
    type: "Button",
    props: { label: "Save" },
    on: { press: { action: "saveField" } },
  };

  expect(appElement(button).problem).toBe(
    "element part runs action saveField, which only a RecordForm's or RecordList's change can run.",
  );
});

it("refuses saveField on a form's Save button", () => {
  const element = {
    ...form({ ...edit, save: "on_button" }),
    on: { save: { action: "saveField" } },
  };

  expect(appElement(element).problem).toBe(
    "element part runs action saveField, which only a RecordForm's or RecordList's change can run.",
  );
});

it("accepts creating a record from a form's state on a button press", () => {
  const button = {
    type: "Button",
    props: { label: "Add job" },
    on: { press: createJob },
  };

  expect(appElement(button).problem).toBeNull();
});

it("refuses creating a record on a form's change", () => {
  expect(appElement({ ...form(edit), on: { change: createJob } }).problem).toBe(
    "element part runs action createRecord, which only a Button's press can run.",
  );
});

it("refuses params on saveField", () => {
  const element = {
    ...form(edit),
    on: { change: { action: "saveField", params: { field: "status" } } },
  };

  expect(appElement(element).problem).toBe("element part has invalid action params.");
});

const edit = { fields: ["status"], state: { $bindState: "/edit" } };

it("refuses change on a form that saves with its Save button", () => {
  expect(
    appElement({ ...form({ ...edit, save: "on_button" }), on: { change: save } }).problem,
  ).toContain(
    'A RecordForm with save "on_button" saves with its Save button, so it binds save, not change.',
  );
});

it("refuses a save binding without on_button", () => {
  expect(appElement({ ...form(edit), on: { save } }).problem).toContain(
    'A RecordForm binds save only with save "on_button".',
  );
});

it("requires a change call when a form saves as you go", () => {
  expect(appElement(form({ ...edit, save: "as_you_go" })).problem).toContain(
    'A RecordForm with save "as_you_go" needs on.change: saveField on an app page, or call for one computed field.',
  );
});

it("refuses a change call on the fields admins add, which may be several", () => {
  const element = { ...form({ ...edit, fields: ["custom.*"] }), on: { change: save } };
  expect(appElement(element).problem).toContain("saves each change, so it holds one field.");
});

it("accepts a Save button for several fields", () => {
  const element = {
    ...form({ ...edit, fields: ["stops", "status"], save: "on_button" }),
    on: { save },
  };
  expect(appElement(element).spec?.elements.part).toMatchObject(element);
});

it("accepts a page with a title field", () => {
  const page = { type: "Page", props: { title: "Job", titleField: "reference" } };
  expect(appElement(page).spec?.elements.part).toMatchObject(page);
});

it("binds a checked row to /checked before calling its action", () => {
  const list = {
    type: "RecordList",
    props: { ...listProps, checkField: "loaded", checkState },
    on: { check: save },
  };
  expect(appElement(list).spec?.elements.part).toMatchObject(list);
});

it.each([
  { name: "checkState", props: { ...listProps, checkState } },
  { name: "on.check", props: listProps, on: { check: save } },
])("requires a checkField for $name", ({ props, on }) => {
  expect(appElement({ type: "RecordList", props, on }).problem).toContain("checkField");
});

it("refuses extra keys in the checked row binding", () => {
  const props = { ...listProps, checkField: "loaded", checkState: { ...checkState, extra: true } };
  expect(appElement({ type: "RecordList", props }).problem).toContain("invalid props");
});

it("refuses a checked row binding that writes server-filled state", () => {
  const props = {
    ...listProps,
    checkField: "loaded",
    checkState: { $bindState: "/route/checked" },
  };
  expect(appElement({ type: "RecordList", props }).problem).toContain("writes /route/checked");
});

function appElement(element: object) {
  return parsePageSpec({ root: "part", elements: { part: element } }, { kind: "app" });
}

function form(props: object) {
  return { type: "RecordForm", props: { ...record, ...props } };
}

function savingForm(fields: string[]) {
  return { ...form({ fields, state: { $bindState: "/edit" } }), on: { change: save } };
}
