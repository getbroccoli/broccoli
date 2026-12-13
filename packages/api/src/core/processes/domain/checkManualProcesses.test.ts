import { expect, it } from "vitest";
import { PAGE_CATALOG_VERSION } from "@getbroccoli/web-sdk/pages";

import { board, dispatch, fleet, garage, jobList } from "#test/support";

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

it("reports every refused process of a module", () => {
  const sideways = { ...dispatch, trigger: { ...dispatch.trigger, layout: "sideways" as never } };
  const misnamed = { ...dispatch, key: "Review" };

  expect(() => checkManualProcesses([fleet({ processes: [sideways, misnamed] })])).toThrow(
    new Error(
      "Module acme.fleet: process dispatch has layout sideways, which is not with_navigation or full_screen.\n" +
        "Module acme.fleet: process key Review is not lowercase letters, digits and hyphens starting with a letter.",
    ),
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

it("refuses an unknown menu icon", () => {
  const trigger = {
    ...dispatch.trigger,
    menu: { label: "Dispatch", position: 10, icon: "rocket" as never },
  };

  expect(() => checkManualProcesses([fleet({ processes: [{ ...dispatch, trigger }] })])).toThrow(
    'menu icon "rocket" is not one of: kanban, list-checks,',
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
