import { expect, it } from "vitest";

import { inputStateOf, type PageSpec } from "./index";

it("returns only the state written by the page's inputs and keeps an empty string", () => {
  const state = {
    run: { subject: "r1" },
    me: "e1",
    steps: { a: { values: { x: "1" } } },
    request: { name: "Ana", note: "", extra: "y" },
    other: 1,
  };

  expect(inputStateOf(page, state)).toStrictEqual({ request: { name: "Ana", note: "" } });
});

it("leaves out an input that is missing from the state", () => {
  expect(inputStateOf(page, { request: { name: "Ana" } })).toStrictEqual({
    request: { name: "Ana" },
  });
});

it("leaves out the state of a form outside the page's shown elements", () => {
  const spec = {
    root: "copy",
    elements: { ...page.elements, copy: { type: "Text", props: { text: "Hello" }, children: [] } },
  } satisfies PageSpec;

  expect(inputStateOf(spec, { request: { name: "Ana" } })).toStrictEqual({});
});

const page: PageSpec = {
  root: "form",
  elements: {
    form: {
      type: "InputForm",
      props: {
        state: { $bindState: "/request" },
        inputs: [
          { name: "name", label: "Name", kind: "text" },
          { name: "note", label: "Note", kind: "long_text" },
        ],
      },
      children: [],
    },
  },
};
