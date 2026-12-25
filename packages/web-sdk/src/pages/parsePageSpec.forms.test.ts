import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

it("keeps the hint on an InputForm input", () => {
  const form = {
    type: "InputForm",
    props: {
      state: { $bindState: "/newJob" },
      inputs: [
        { name: "reference", label: "Reference", kind: "text", hint: "As on the job card." },
      ],
    },
  };

  const parsed = parsePageSpec({ root: "form", elements: { form } }, { kind: "app" });

  expect(parsed.spec?.elements.form).toMatchObject(form);
});

it("refuses a RecordForm hint for a field outside the form", () => {
  const form = {
    type: "RecordForm",
    props: { ...recordFormProps, hints: { driver: "Choose the assigned driver." } },
  };

  expect(parsePageSpec({ root: "form", elements: { form } }, { kind: "app" }).problem).toBe(
    "element form gives a hint for driver, which is not one of its fields.",
  );
});

it("refuses a RecordForm hint for the fields admins add", () => {
  const form = {
    type: "RecordForm",
    props: { ...recordFormProps, fields: ["custom.*"], hints: { "custom.*": "Ask IT." } },
  };

  expect(parsePageSpec({ root: "form", elements: { form } }, { kind: "app" }).problem).toBe(
    "element form gives a hint for custom.*, which is not one of its fields.",
  );
});

it("refuses a RecordForm hint longer than 120 characters", () => {
  const form = {
    type: "RecordForm",
    props: { ...recordFormProps, hints: { reference: "a".repeat(121) } },
  };

  expect(parsePageSpec({ root: "form", elements: { form } }, { kind: "app" }).problem).toBe(
    "element form has invalid props at hints.reference.",
  );
});

it('refuses a standalone RecordForm with save "on_button" and no save binding', () => {
  const parsed = parsePageSpec(
    { root: "form", elements: { form: buttonSaveForm } },
    { kind: "app" },
  );

  expect(parsed.problem).toEqual(expect.stringContaining("binds save to call"));
});

it('accepts a Dialog with a RecordForm whose "on_button" save is handled by the Dialog footer', () => {
  const dialog = {
    type: "Dialog",
    props: {
      title: "Edit job",
      open: { $bindState: "/dialog/editJob" },
      form: recordFormProps.state,
    },
    children: ["form"],
    slots: { actions: ["submit"] },
  };
  const submit = {
    type: "Button",
    props: { label: "Save" },
    on: {
      press: {
        action: "call",
        params: {
          name: "acme.fleet.renameJob",
          values: { reference: { $state: "/editJob/reference" } },
        },
      },
    },
  };

  const parsed = parsePageSpec(
    { root: "dialog", elements: { dialog, form: buttonSaveForm, submit } },
    { kind: "app" },
  );

  expect(parsed.problem).toBeNull();
});

it('refuses a RecordForm with save "as_you_go" and no change binding', () => {
  const form = { type: "RecordForm", props: { ...recordFormProps, save: "as_you_go" } };

  const parsed = parsePageSpec({ root: "form", elements: { form } }, { kind: "app" });

  expect(parsed.problem).toEqual(
    expect.stringContaining(
      "needs on.change: saveField on an app page, or call for one computed field",
    ),
  );
});

const recordFormProps = {
  recordType: "acme.fleet.Job",
  recordId: "J-1",
  fields: ["reference"],
  state: { $bindState: "/editJob" },
};

const buttonSaveForm = {
  type: "RecordForm",
  props: { ...recordFormProps, save: "on_button" },
};
