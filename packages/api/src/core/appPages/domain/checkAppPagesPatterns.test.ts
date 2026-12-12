import { expect, it } from "vitest";
import { z } from "zod";

import { fleet } from "#test/support";

import { type AppPageModule, checkAppPages } from "./checkAppPages";

it.each([
  { source: "list columns", props: { columns: ["reference"] } },
  {
    source: "view columns",
    props: {
      columns: ["date"],
      views: [{ name: "All" }, { name: "References", columns: ["reference"] }],
    },
  },
  {
    source: "optional columns",
    props: { columns: ["date"], toolbar: true, optionalColumns: ["reference"] },
  },
])("refuses a blank record port label in $source", ({ props }) => {
  const recordTypes = fleet().recordTypes!;
  const job = recordTypes["acme.fleet.Job"];
  if (!job?.port || !("permissions" in job)) throw new Error("Missing scoped job record port");
  const port = job.port;
  const fields = port.fields.map((field) =>
    field.name === "reference" ? { ...field, label: " " } : field,
  );
  const list = {
    type: "RecordList",
    props: { recordType: "acme.fleet.Job", ...props },
  };
  const spec = { root: "list", elements: { list } };

  expect(
    refusal(spec, { ...recordTypes, "acme.fleet.Job": { ...job, port: { ...port, fields } } }),
  ).toBe(
    "Module acme.fleet: page /jobs element list shows column reference of acme.fleet.Job, whose label is empty; give the field a label in its record port.",
  );
});

it("refuses a Button that saves a field the form saves as you go", () => {
  const elements = { page, stopsForm: asYouGoForm, button: saveStops };

  expect(refusal({ root: "page", elements })).toBe(
    'Module acme.fleet: page /jobs element button saves stops again, which form stopsForm saves as you go; remove the button, or give the form save "on_button" and its own Save.',
  );
});

it("refuses a Tabs with one tab", () => {
  const elements = {
    tabs: { type: "Tabs", props: {}, children: ["overview"] },
    overview: { type: "Tab", props: { label: "Overview" } },
  };

  expect(refusal({ root: "tabs", elements })).toBe(
    "Module acme.fleet: page /jobs element tabs has 1 tab; a Tabs needs two tabs or more, or show its parts without Tabs.",
  );
});

it("accepts a Button in a Dialog that saves a field an outside form saves as you go", () => {
  const elements = {
    page: { ...page, children: ["stopsForm", "dialog"] },
    stopsForm: asYouGoForm,
    dialog: {
      type: "Dialog",
      props: { title: "Edit job", open: { $bindState: "/editJob/open" } },
      slots: { actions: ["button"] },
    },
    button: saveStops,
  };

  expect(refusal({ root: "page", elements })).toBeNull();
});

it("accepts a Button that saves a field a RecordForm saves with its own Save button", () => {
  const stopsForm = {
    type: "RecordForm",
    props: { ...asYouGoForm.props, save: "on_button" },
    on: { save: saveStops.on.press },
  };
  const elements = { page, stopsForm, button: saveStops };

  expect(refusal({ root: "page", elements })).toBeNull();
});

it("accepts a Button whose call values name no field the form saves as you go", () => {
  const button = {
    type: "Button",
    props: { label: "Mark loaded" },
    on: { press: callUpdateJob({ loaded: true }) },
  };
  const elements = { page, stopsForm: asYouGoForm, button };

  expect(refusal({ root: "page", elements })).toBeNull();
});

const page = { type: "Page", props: { title: "Jobs" }, children: ["stopsForm", "button"] };

const asYouGoForm = {
  type: "RecordForm",
  props: {
    recordType: "acme.fleet.Job",
    recordId: "J-1",
    fields: ["stops"],
    state: { $bindState: "/job" },
  },
  on: { change: callUpdateJob({ stops: { $state: "/job/stops" } }) },
};

const saveStops = {
  type: "Button",
  props: { label: "Save stops" },
  on: { press: callUpdateJob({ stops: { $state: "/job/stops" } }) },
};

function callUpdateJob(values: Record<string, unknown>) {
  return { action: "call", params: { name: "acme.fleet.updateJob", values } };
}

function refusal(spec: unknown, recordTypes = fleet().recordTypes) {
  const module: AppPageModule = {
    ...fleet({ processes: [], pages: [] }),
    recordTypes,
    appPages: [{ path: "/jobs", frame: "app", catalog: "^0.1.7", spec }],
    pageActions: {
      "acme.fleet.updateJob": {
        params: z.object({ stops: z.number().optional(), loaded: z.boolean().optional() }),
        run: () => Promise.resolve(),
      },
    },
  };
  try {
    checkAppPages([module]);
  } catch (error) {
    return (error as Error).message;
  }
  return null;
}
