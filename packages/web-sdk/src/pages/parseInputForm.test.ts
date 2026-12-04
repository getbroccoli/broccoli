import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

it("keeps the input names, kinds and state binding of an input-only form", () => {
  const props = {
    inputs: [
      { name: "name", label: "Name", kind: "text", required: true },
      { name: "email", label: "Email", kind: "email" },
      { name: "details", label: "Details", kind: "long_text" },
    ],
    state,
  };
  expect(parseForm(props)).toMatchObject({
    spec: { elements: { form: { type: "RecordForm", props } } },
    problem: null,
  });
});

it("refuses an input of an unknown kind", () => {
  expect(
    parseForm({ inputs: [{ name: "day", label: "Day", kind: "calendar" }], state }),
  ).toMatchObject({
    spec: null,
    problem: expect.stringContaining("form") as unknown,
  });
});

it("refuses a form that mixes inputs with record fields", () => {
  expect(
    parseForm({
      inputs: [{ name: "name", label: "Name", kind: "text" }],
      recordType: "acme.fleet.Job",
      fields: ["driver"],
      state,
    }),
  ).toMatchObject({
    spec: null,
    problem: expect.stringContaining("form") as unknown,
  });
});

const state = { $bindState: "/request" };

function parseForm(props: unknown) {
  return parsePageSpec({ root: "form", elements: { form: { type: "RecordForm", props } } });
}
