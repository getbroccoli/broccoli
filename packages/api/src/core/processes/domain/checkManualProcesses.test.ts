import { expect, it } from "vitest";
import { parseUuid } from "@broccoli/sdk";
import type { ManualProcessDeclaration, PageDeclaration } from "@broccoli/sdk/processes";
import type { RecordTypeRegistration } from "@broccoli/sdk/records";
import type { PermissionObject } from "@broccoli/sdk/security";
import { PAGE_CATALOG_VERSION } from "@broccoli/web-sdk/pages";

import { checkManualProcesses, type ManualProcessModule } from "./index";

it("accepts Dispatch with its board page", () => {
  expect(() => checkManualProcesses([fleet()])).not.toThrow();
});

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
    checkManualProcesses([fleet({ dependsOn: [garage.id], pages: [page] }), garage]),
  ).not.toThrow();
});

it("accepts a module without processes or pages", () => {
  expect(() => checkManualProcesses([{ id: "acme.empty", dependsOn: [] }])).not.toThrow();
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

it("refuses duplicate page ids", () => {
  expect(() => checkManualProcesses([fleet({ pages: [board(), board()] })])).toThrow(
    new Error("Module acme.fleet: two pages have the id board."),
  );
});

it("requires in-app visibility", () => {
  const process = { ...dispatch, trigger: { ...dispatch.trigger, visibility: [] } };
  expect(() => checkManualProcesses([fleet({ processes: [process] })])).toThrow(
    new Error("Module acme.fleet: process dispatch must be visible in_app."),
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
  expect(() => checkManualProcesses([fleet({ pages: [page] })])).toThrow(
    new Error(
      `Module acme.fleet: page board needs page catalog ^99.0.0, but this build has ${PAGE_CATALOG_VERSION}.`,
    ),
  );
});

it("identifies the module, page and element of an invalid spec", () => {
  const page = board({ type: "Chart", props: {} });
  expect(() => checkManualProcesses([fleet({ pages: [page] })])).toThrow(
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
  expect(() => checkManualProcesses([fleet({ pages: [page] })])).toThrow(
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
  expect(() => checkManualProcesses([fleet({ pages: [page] }), garage])).toThrow(
    new Error(
      "Module acme.fleet: page board element list names record type acme.garage.Truck, which has no record port in the module or a module it depends on.",
    ),
  );
});

it("refuses a column absent from the record port", () => {
  const page = board({ type: "RecordList", props: { ...jobList.props, columns: ["nope"] } });
  expect(() => checkManualProcesses([fleet({ pages: [page] })])).toThrow(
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
  expect(() => checkManualProcesses([fleet({ pages: [page] })])).toThrow(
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
  expect(() => checkManualProcesses([fleet({ pages: [page] })])).toThrow(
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
  expect(() => checkManualProcesses([fleet({ pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list filters on field truck with an operator or value its kind does not take.",
    ),
  );
});

it("accepts a truck filter with a UUID", () => {
  const filter = [{ field: "truck", equals: "00000000-0000-4000-8000-000000000001" }];
  const page = board({ type: "RecordList", props: { ...jobList.props, filter } });
  expect(() => checkManualProcesses([fleet({ pages: [page] })])).not.toThrow();
});

it("refuses $today on a text field", () => {
  const filter = [{ field: "reference", equals: "$today" }];
  const page = board({ type: "RecordList", props: { ...jobList.props, filter } });
  expect(() => checkManualProcesses([fleet({ pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list uses $today on field reference, which is not a date.",
    ),
  );
});

const dispatch: ManualProcessDeclaration = {
  key: "dispatch",
  trigger: { kind: "manual", visibility: ["in_app"], menu: { label: "Dispatch", position: 10 } },
  subject: { recordType: "acme.fleet.Job" },
  steps: [{ kind: "page", key: "board", page: "board" }],
};

const jobList = {
  type: "RecordList",
  props: {
    recordType: "acme.fleet.Job",
    columns: ["truck", "driver", "status"],
    filter: [{ field: "date", from: "$today", to: "$today" }],
  },
};

function board(list: unknown = jobList): PageDeclaration {
  return {
    id: "board",
    title: "Jobs today",
    catalog: PAGE_CATALOG_VERSION,
    spec: {
      root: "page",
      elements: {
        page: { type: "Page", props: { title: "Jobs today" }, children: ["list"] },
        list,
      },
    },
  };
}

function fleet(overrides: Partial<ManualProcessModule> = {}): ManualProcessModule {
  return {
    id: "acme.fleet",
    dependsOn: [],
    recordTypes: fleetTypes,
    processes: [dispatch],
    pages: [board()],
    ...overrides,
  };
}

const jobRegistration = {
  graphqlType: "RecordRow",
  canonicalId: (id: string) => id,
  loadRecords: () => Promise.resolve(new Map()),
  subjectsOf: () => Promise.resolve(new Map()),
  permissions: { object: "acme.fleet.job" as PermissionObject, editableFields: [] },
  port: {
    label: "Job",
    labelPlural: "Jobs",
    title: "reference",
    fields: [
      { name: "reference", label: "Reference", kind: "text", filterable: true },
      { name: "date", label: "Date", kind: "date", filterable: true, sortable: true },
      {
        name: "status",
        label: "Status",
        kind: "choice",
        filterable: true,
        options: [{ id: "planned", label: "Planned" }],
      },
      { name: "truck", label: "Truck", kind: "link", to: "acme.fleet.Truck", filterable: true },
      { name: "driver", label: "Driver", kind: "person", filterable: true },
      { name: "notes", label: "Notes", kind: "text" },
    ],
    list: () => {
      throw new Error("Unexpected list");
    },
    read: () => {
      throw new Error("Unexpected read");
    },
  },
} as const;

const truckRegistration = {
  ...jobRegistration,
  canonicalId: parseUuid,
  permissions: { object: "acme.fleet.truck" as PermissionObject, editableFields: [] },
  port: {
    ...jobRegistration.port,
    label: "Truck",
    labelPlural: "Trucks",
    title: "plate",
    fields: [{ name: "plate", label: "Plate", kind: "text" }],
  },
} as const;

const fleetTypes: Record<string, RecordTypeRegistration> = {
  "acme.fleet.Job": jobRegistration,
  "acme.fleet.Truck": truckRegistration,
};
const garageTypes: Record<string, RecordTypeRegistration> = {
  "acme.garage.Truck": {
    ...truckRegistration,
    permissions: { object: "acme.garage.truck" as PermissionObject, editableFields: [] },
  },
};
const garage = { id: "acme.garage", dependsOn: [], recordTypes: garageTypes };
