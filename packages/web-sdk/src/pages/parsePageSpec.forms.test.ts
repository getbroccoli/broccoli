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

it("refuses a RecordForm hint longer than 120 characters", () => {
  const form = {
    type: "RecordForm",
    props: { ...recordFormProps, hints: { reference: "a".repeat(121) } },
  };

  expect(parsePageSpec({ root: "form", elements: { form } }, { kind: "app" }).problem).toBe(
    "element form has invalid props at hints.reference.",
  );
});

const recordFormProps = {
  recordType: "acme.fleet.Job",
  recordId: "J-1",
  fields: ["reference"],
  state: { $bindState: "/editJob" },
};
