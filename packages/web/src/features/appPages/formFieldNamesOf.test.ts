import { expect, it } from "vitest";

import { formFieldNamesOf } from "./formFieldNamesOf";

it("lists the fields of record forms and the inputs of input forms", () => {
  const spec = {
    root: "page",
    elements: {
      page: { type: "Page", props: {}, children: ["detail", "status", "name"] },
      detail: { type: "RecordDetail", props: { fields: ["date"] }, children: [] },
      status: { type: "RecordForm", props: { fields: ["status", "points"] }, children: [] },
      name: {
        type: "InputForm",
        props: { inputs: [{ name: "name", label: "Name", kind: "text" }] },
        children: [],
      },
    },
  };

  expect(formFieldNamesOf(spec)).toEqual(new Set(["status", "points", "name"]));
});

it("lists nothing for a page without forms", () => {
  const spec = {
    root: "page",
    elements: { page: { type: "Text", props: { text: "No assets yet." }, children: [] } },
  };

  expect(formFieldNamesOf(spec)).toEqual(new Set());
});
