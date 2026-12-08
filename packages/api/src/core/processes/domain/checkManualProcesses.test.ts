/* eslint-disable max-lines -- one fleet of fixtures for every page catalog check. */
import { expect, it } from "vitest";
import { PAGE_CATALOG_VERSION } from "@broccoli/web-sdk/pages";

import { board, dispatch, fleet, garage, job, jobList, selectedJob } from "#test/support";

import { checkManualProcesses } from "./index";

it("refuses an unknown layout", () => {
  const trigger = { ...dispatch.trigger, layout: "sideways" as never };

  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, trigger }] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch has layout sideways, which is not with_navigation or full_screen.",
    ),
  );
});

it("defaults an omitted layout to with_navigation", () => {
  const [process] = checkManualProcesses([fleet()]);

  expect(process).toMatchObject({ layout: "with_navigation" });
});

it("keeps a declared full_screen layout", () => {
  const trigger = { ...dispatch.trigger, layout: "full_screen" } as const;

  const [process] = checkManualProcesses([fleet({ processes: [{ ...dispatch, trigger }] })]);

  expect(process).toMatchObject({ layout: "full_screen" });
});

it("accepts a list of records offered by a declared dependency", () => {
  const page = board({
    type: "RecordList",
    props: { recordType: "acme.garage.Truck", columns: ["plate"] },
  });
  expect(() =>
    checkManualProcesses([fleet({ dependsOn: [garage.id], processes: [], pages: [page] }), garage]),
  ).not.toThrow();
});

it("accepts a module without processes or pages", () => {
  expect(() => checkManualProcesses([{ id: "acme.empty", dependsOn: [] }])).not.toThrow();
});

it("refuses an input whose state path lies inside another input on the same page", () => {
  const givenName = {
    type: "InputForm",
    props: {
      state: { $bindState: "/request/name" },
      inputs: [{ name: "first", label: "First name", kind: "text" }],
    },
  };
  expect(() => checkInputs({ contact: nameForm, givenName })).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step board shows page board, whose input at /request/name/first lies inside the input at /request/name.",
    ),
  );
});

it("refuses two shown inputs that write the same path even when the step does not return it", () => {
  expect(() => checkInputs({ first: nameForm, second: nameForm })).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step board shows page board, whose two inputs write /request/name.",
    ),
  );
});

it.for([
  { hidden: "form", form: { visible: { $state: "/showForm" } } },
  { hidden: "parent", parent: { visible: { $state: "/showForm" } } },
  { hidden: "repeated parent", parent: { repeat: { statePath: "/rows" } } },
])("refuses a required input when its $hidden may be hidden", ({ form, parent }) => {
  const section = { type: "Section", props: {}, children: ["form"], ...parent };
  const elements = { form: { ...requiredNameForm, ...form }, parent: section };
  expect(() => checkInputs(elements, {}, ["parent"])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step board shows page board, whose required input at /request/name may be hidden.",
    ),
  );
});

it("accepts a required input when its form sets visible to true", () => {
  expect(() => checkInputs({ form: { ...requiredNameForm, visible: true } })).not.toThrow();
});

it("accepts an optional input when its form may be hidden", () => {
  expect(() =>
    checkInputs({ form: { ...nameForm, visible: { $state: "/showForm" } } }),
  ).not.toThrow();
});

it("refuses a returned path filled by both an input and a list selection", () => {
  const list = {
    ...jobList,
    props: { ...jobList.props, selection: { $bindState: "/request/name" } },
  };
  expect(() => checkInputs({ form: nameForm, list }, { name: "/request/name" })).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step board returns value name from /request/name, which two elements fill.",
    ),
  );
});

it("refuses duplicate process keys", () => {
  expect(() => checkManualProcesses([fleet({ processes: [dispatch, dispatch] })])).toThrow(
    new Error("Module acme.fleet: two processes are keyed dispatch."),
  );
});

it.for(["dispatch/review", "Dispatch", "2dispatch"])(
  "refuses the invalid process key %s",
  (key) => {
    const process = { ...dispatch, key };
    expect(() => checkManualProcesses([fleet({ processes: [process] })])).toThrow(
      new Error(
        `Module acme.fleet: process key ${key} is not lowercase letters, digits and hyphens starting with a letter.`,
      ),
    );
  },
);

it.for([10.5, -2147483649, 2147483648])("refuses the invalid menu position %s", (position) => {
  const trigger = { ...dispatch.trigger, menu: { label: "Dispatch", position } };
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, trigger }] })])).toThrow(
    new Error(
      `Module acme.fleet: process dispatch has menu position ${position}, which is not a whole number from -2147483648 to 2147483647.`,
    ),
  );
});

it("refuses a blank menu label", () => {
  const trigger = { ...dispatch.trigger, menu: { label: "   ", position: 10 } };
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, trigger }] })])).toThrow(
    new Error("Module acme.fleet: process dispatch has a blank menu label."),
  );
});

it("refuses duplicate page ids", () => {
  expect(() => checkManualProcesses([fleet({ pages: [board(), board()] })])).toThrow(
    new Error("Module acme.fleet: two pages have the id board."),
  );
});

it("requires in-app visibility", () => {
  const process = { ...dispatch, trigger: { ...dispatch.trigger, visibility: [] } };
  expect(() => checkManualProcesses([fleet({ processes: [process] })])).toThrow(
    new Error("Module acme.fleet: process dispatch must be visible in_app, public or both."),
  );
});

it("requires at least one step", () => {
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, steps: [] }] })])).toThrow(
    new Error("Module acme.fleet: process dispatch has no steps."),
  );
});

it("refuses a step that shows an undeclared page", () => {
  const steps = [{ kind: "page", key: "board", page: "missing" }] as const;
  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, steps }] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch step board shows page missing, which the module does not declare.",
    ),
  );
});

it("refuses a subject from an undeclared dependency", () => {
  const process = { ...dispatch, subject: { recordType: "acme.garage.Truck" } };
  expect(() => checkManualProcesses([fleet({ processes: [process] }), garage])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch names subject record type acme.garage.Truck, which has no record port in the module or a module it depends on.",
    ),
  );
});

it("refuses an incompatible page catalog version", () => {
  const page = { ...board(), catalog: "^99.0.0" };
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      `Module acme.fleet: page board needs page catalog ^99.0.0, but this build has ${PAGE_CATALOG_VERSION}.`,
    ),
  );
});

it("identifies the module, page and element of an invalid spec", () => {
  const page = board({ type: "Chart", props: {} });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list is a Chart, which the page catalog does not offer.",
    ),
  );
});

it("refuses a Page heading that differs from its declared title", () => {
  const page = {
    ...board(),
    spec: { root: "page", elements: { page: { type: "Page", props: { title: "Today's jobs" } } } },
  };
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element page has title Today's jobs, which differs from the page's title Jobs today.",
    ),
  );
});

it("refuses a record list from an undeclared dependency", () => {
  const page = board({
    type: "RecordList",
    props: { recordType: "acme.garage.Truck", columns: ["plate"] },
  });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] }), garage])).toThrow(
    new Error(
      "Module acme.fleet: page board element list names record type acme.garage.Truck, which has no record port in the module or a module it depends on.",
    ),
  );
});

it("refuses a column absent from the record port", () => {
  const page = board({ type: "RecordList", props: { ...jobList.props, columns: ["nope"] } });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list shows field nope, which acme.fleet.Job does not describe.",
    ),
  );
});

it("refuses a filter on a field the port does not mark filterable", () => {
  const page = board({
    type: "RecordList",
    props: { ...jobList.props, filter: [{ field: "notes", contains: "urgent" }] },
  });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list filters on field notes, which acme.fleet.Job does not mark filterable.",
    ),
  );
});

it("refuses a contains filter on a choice field", () => {
  const page = board({
    type: "RecordList",
    props: { ...jobList.props, filter: [{ field: "status", contains: "plan" }] },
  });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list filters on field status with an operator or value its kind does not take.",
    ),
  );
});

it("refuses a truck filter with an id the Truck record type rejects", () => {
  const page = board({
    type: "RecordList",
    props: { ...jobList.props, filter: [{ field: "truck", equals: "not-a-uuid" }] },
  });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list filters on field truck with an operator or value its kind does not take.",
    ),
  );
});

it("accepts a truck filter with a UUID", () => {
  const filter = [{ field: "truck", equals: "00000000-0000-4000-8000-000000000001" }];
  const page = board({ type: "RecordList", props: { ...jobList.props, filter } });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).not.toThrow();
});

it("refuses $today on a text field", () => {
  const filter = [{ field: "reference", equals: "$today" }];
  const page = board({ type: "RecordList", props: { ...jobList.props, filter } });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list uses $today on field reference, which is not a date.",
    ),
  );
});

it.for([
  { type: "RecordDetail", fields: { fields: ["reference"] } },
  { type: "Field", fields: { field: "reference" } },
  { type: "Status", fields: { field: "status" } },
  { type: "Markdown", fields: { field: "description" } },
])("refuses a $type showing a record from an undeclared dependency", ({ type, fields }) => {
  const details = { type, props: { ...selectedJob, recordType: "acme.other.Thing", ...fields } };
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [job({ details })] })])).toThrow(
    new Error(
      "Module acme.fleet: page job element details names record type acme.other.Thing, which has no record port in the module or a module it depends on.",
    ),
  );
});

it("refuses a detail field absent from the record port", () => {
  const details = { type: "RecordDetail", props: { ...selectedJob, fields: ["truck", "colour"] } };
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [job({ details })] })])).toThrow(
    new Error(
      "Module acme.fleet: page job element details shows field colour, which acme.fleet.Job does not describe.",
    ),
  );
});

it("refuses a status field that is not a choice", () => {
  const status = { type: "Status", props: { ...selectedJob, field: "date" } };
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [job({ status })] })])).toThrow(
    new Error(
      "Module acme.fleet: page job element status shows field date as a status, which is not a choice.",
    ),
  );
});

it("accepts Markdown of a Markdown field", () => {
  const details = { type: "Markdown", props: { ...selectedJob, field: "description" } };

  expect(() =>
    checkManualProcesses([fleet({ processes: [], pages: [job({ details })] })]),
  ).not.toThrow();
});

it("refuses Markdown of a field that is not a Markdown field", () => {
  const details = { type: "Markdown", props: { ...selectedJob, field: "notes" } };
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [job({ details })] })])).toThrow(
    new Error(
      "Module acme.fleet: page job element details shows field notes as Markdown, which is not a Markdown field.",
    ),
  );
});

it("refuses Markdown of a field absent from the record port", () => {
  const details = { type: "Markdown", props: { ...selectedJob, field: "colour" } };
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [job({ details })] })])).toThrow(
    new Error(
      "Module acme.fleet: page job element details shows field colour, which acme.fleet.Job does not describe.",
    ),
  );
});

const nameForm = {
  type: "InputForm",
  props: {
    state: { $bindState: "/request" },
    inputs: [{ name: "name", label: "Name", kind: "text" }],
  },
};

const requiredNameForm = {
  ...nameForm,
  props: { ...nameForm.props, inputs: [{ ...nameForm.props.inputs[0], required: true }] },
};

function checkInputs(
  elements: Record<string, unknown>,
  values: Record<string, string> = {},
  children = Object.keys(elements),
) {
  const page = {
    ...board(),
    spec: {
      root: "section",
      elements: { section: { type: "Section", props: {}, children }, ...elements },
    },
  };
  const process = {
    ...dispatch,
    steps: [{ kind: "page", key: "board", page: "board", values }] as const,
  };
  return checkManualProcesses([fleet({ pages: [page], processes: [process] })]);
}
