import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import { expect, it } from "vitest";

import { board, fleet, garage, job, jobList, selectedJob } from "#test/support";

import { checkManualProcesses, checkPageSpec } from "./index";

it("accepts a list of records offered by a declared dependency", () => {
  const page = board({
    type: "RecordList",
    props: { recordType: "acme.garage.Truck", columns: ["plate"] },
  });
  expect(() =>
    checkManualProcesses([fleet({ dependsOn: [garage.id], processes: [], pages: [page] }), garage]),
  ).not.toThrow();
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

it("accepts createdBy as a list column", () => {
  const page = board({ ...jobList, props: { ...jobList.props, columns: ["createdBy"] } });

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).not.toThrow();
});

it("refuses sorting a list by createdBy", () => {
  const order = { field: "createdBy", direction: "ASC" };
  const page = board({ ...jobList, props: { ...jobList.props, order } });

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    "sorts on field createdBy",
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

it("refuses a view that sorts on a field the port does not mark sortable", () => {
  const views = [{ name: "All" }, { name: "Planned", order: { field: "notes", direction: "ASC" } }];
  const page = board({ ...jobList, props: { ...jobList.props, views } });

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list sorts on field notes, which acme.fleet.Job does not mark sortable.",
    ),
  );
});

it("refuses a view that filters on a field the port does not mark filterable", () => {
  const views = [
    { name: "All" },
    { name: "Planned", filter: [{ field: "notes", contains: "urgent" }] },
  ];
  const page = board({ ...jobList, props: { ...jobList.props, views } });

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list filters on field notes, which acme.fleet.Job does not mark filterable.",
    ),
  );
});

it("refuses a view with a column absent from the record port", () => {
  const views = [{ name: "All" }, { name: "Planned", columns: ["colour"] }];
  const page = board({ ...jobList, props: { ...jobList.props, views } });

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list shows field colour, which acme.fleet.Job does not describe.",
    ),
  );
});

it.each([
  { optionalColumn: "loaded", distinctFields: 100, problem: null },
  {
    optionalColumn: "notes",
    distinctFields: 101,
    problem: "element list requests more than 100 fields",
  },
])("checks a view requesting $distinctFields distinct fields", ({ optionalColumn, problem }) => {
  const columns = Array.from({ length: 99 }, (_, index) => `field${index}`);
  const jobPort = fleet().recordTypes![jobList.props.recordType]!.port!;
  const port = {
    ...jobPort,
    fields: [
      ...jobPort.fields,
      ...columns.map((name) => ({ name, label: name, kind: "text" as const })),
    ],
  };
  const page = board({
    ...jobList,
    props: {
      ...jobList.props,
      views: [{ name: "All" }, { name: "Detailed", columns }],
      optionalColumns: [optionalColumn],
      checkField: "loaded",
    },
  });

  const checked = checkPageSpec(
    page,
    "app",
    () => port,
    (_, id) => id,
    () => false,
    () => false,
  );

  expect(typeof checked === "string" ? checked : null).toBe(problem);
});

it("refuses an optional column absent from the record port", () => {
  const page = board({ ...jobList, props: { ...jobList.props, optionalColumns: ["colour"] } });

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list shows field colour, which acme.fleet.Job does not describe.",
    ),
  );
});

it("accepts a list with two valid views, a toolbar and an optional column", () => {
  const views = [
    { name: "All" },
    {
      name: "Planned",
      filter: [{ field: "status", equals: "planned" }],
      order: { field: "date", direction: "DESC" },
      columns: ["reference", "date"],
    },
  ];
  const page = board({
    ...jobList,
    props: { ...jobList.props, views, toolbar: true, optionalColumns: ["notes"] },
  });

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).not.toThrow();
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

it("accepts createdBy in RecordDetail fields", () => {
  const details = { type: "RecordDetail", props: { ...selectedJob, fields: ["createdBy"] } };
  const page = job({ details });

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).not.toThrow();
});

it("accepts createdBy in a Field", () => {
  const reference = { type: "Field", props: { ...selectedJob, field: "createdBy" } };
  const page = job({ reference });

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).not.toThrow();
});

it("refuses createdBy in RecordForm fields", () => {
  const details = {
    type: "RecordForm",
    props: { ...selectedJob, fields: ["createdBy"], state: { $bindState: "/edit" } },
  };
  const page = job({ details });

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    "shows field createdBy, which acme.fleet.Job does not describe",
  );
});

it("refuses a date-time field in a RecordForm", () => {
  const details = {
    type: "RecordForm",
    props: { ...selectedJob, fields: ["createdAt"], state: { $bindState: "/edit" } },
  };
  const page = job({ details });

  expect(() =>
    checkManualProcesses([
      fleet({
        recordTypes: fleetWithCreatedAtField(),
        pages: [board(), page],
      }),
    ]),
  ).toThrow(
    new Error(
      "Module acme.fleet: page job element details shows field createdAt in a form, which cannot edit a date-time field; show it with a Field element.",
    ),
  );
});

function fleetWithCreatedAtField(): Record<string, RecordTypeRegistration> {
  const recordTypes = fleet().recordTypes!;
  const jobType = recordTypes["acme.fleet.Job"]!;
  if (!jobType.port || !("permissions" in jobType)) {
    throw new Error("Missing scoped job record port");
  }
  const fields = [
    ...jobType.port.fields,
    { name: "createdAt", label: "Created", kind: "datetime", sortable: true } as const,
  ];
  return {
    ...recordTypes,
    "acme.fleet.Job": { ...jobType, port: { ...jobType.port, fields } },
  };
}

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
