import { expect, it } from "vitest";

import { parsePageSpec } from "./index";

const record = { recordType: "acme.fleet.Job", recordId: { $state: "/steps/board/values/jobId" } };
const listProps = { recordType: "acme.fleet.Job", columns: ["truck", "driver", "status"] };
const save = { action: "call", params: { name: "acme.fleet.save", values: {} } };
const checkState = { $bindState: "/checked" };

it("accepts saving one form field on change", () => {
  expect(appElement(savingForm(["stops"])).problem).toBeNull();
});

it("refuses saving two form fields on change", () => {
  expect(appElement(savingForm(["stops", "status"])).problem).toContain(
    "saves each change, so it holds one field",
  );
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
