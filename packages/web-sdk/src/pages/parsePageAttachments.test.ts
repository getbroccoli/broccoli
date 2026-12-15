import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

const record = { recordType: "acme.fleet.Job", recordId: "A" };

it.for(["A", { $state: "/steps/board/values/itemId" }])(
  "accepts attachments for record %j",
  (recordId) => {
    const files = { type: "Attachments", props: { recordType: "acme.fleet.Job", recordId } };
    expect(parsePageSpec({ root: "files", elements: { files } }, { kind: "process" })).toEqual({
      spec: { root: "files", elements: { files: { ...files, children: [] } } },
      problem: null,
    });
  },
);

it.for(["side", "sheet"])("accepts attachments in the %s preview", (preview) => {
  const files = { type: "Attachments", props: { ...record, preview } };
  expect(parsePageSpec({ root: "files", elements: { files } }, { kind: "process" })).toEqual({
    spec: { root: "files", elements: { files: { ...files, children: [] } } },
    problem: null,
  });
});

it.for([
  { name: "download URL", props: { ...record, url: "/other" }, problem: "has invalid props." },
  { name: "accept list", props: { ...record, accept: "image/png" }, problem: "has invalid props." },
  {
    name: "missing record id",
    props: { recordType: record.recordType },
    problem: "has invalid props at recordId.",
  },
  {
    name: "empty record type",
    props: { ...record, recordType: "" },
    problem: "has invalid props at recordType.",
  },
  {
    name: "unknown preview",
    props: { ...record, preview: "modal" },
    problem: "has invalid props at preview.",
  },
  {
    name: "null preview",
    props: { ...record, preview: null },
    problem: "has invalid props at preview.",
  },
])("refuses attachments with a $name", ({ props, problem }) => {
  const files = { type: "Attachments", props };
  expect(parsePageSpec({ root: "files", elements: { files } }, { kind: "process" }).problem).toBe(
    `element files ${problem}`,
  );
});

it("refuses children on Attachments", () => {
  const files = { type: "Attachments", props: record, children: ["text"] };
  const text = { type: "Text", props: { text: "Files" } };
  expect(
    parsePageSpec({ root: "files", elements: { files, text } }, { kind: "process" }).problem,
  ).toBe("element files is a Attachments, which takes no children.");
});

it("refuses a press binding on Attachments", () => {
  const files = {
    type: "Attachments",
    props: record,
    on: { press: { action: "result", params: { code: "open" } } },
  };
  expect(parsePageSpec({ root: "files", elements: { files } }, { kind: "process" }).problem).toBe(
    "element files handles event press, which a Attachments does not give.",
  );
});
