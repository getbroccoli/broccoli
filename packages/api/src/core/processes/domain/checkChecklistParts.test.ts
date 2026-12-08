import { expect, it } from "vitest";

import { board, fleet, job, jobList, selectedJob } from "#test/support";

import { checkManualProcesses } from "./index";

it.for([
  { field: "reference", reason: "a field it does not mark sortable" },
  { field: "colour", reason: "a field it does not describe" },
])("refuses a list sorted on $reason", ({ field }) => {
  const order = { field, direction: "DESC" };
  const page = board({ type: "RecordList", props: { ...jobList.props, order } });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      `Module acme.fleet: page board element list sorts on field ${field}, which acme.fleet.Job does not mark sortable.`,
    ),
  );
});

it("accepts a list sorted on a sortable field and checking a boolean one", () => {
  const order = { field: "date", direction: "DESC" };
  const props = { ...jobList.props, order, checkField: "loaded" };
  const page = board({ type: "RecordList", props });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).not.toThrow();
});

it("accepts a Progress of number fields", () => {
  const progress = { type: "Progress", props: { ...selectedJob, done: "stops", total: "stops" } };
  expect(() =>
    checkManualProcesses([fleet({ processes: [], pages: [job({ progress })] })]),
  ).not.toThrow();
});

it("refuses a list checking a field that is not a boolean", () => {
  const page = board({ type: "RecordList", props: { ...jobList.props, checkField: "status" } });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list shows field status as a check, which is not a boolean.",
    ),
  );
});

it("refuses a list checking a field the record port does not describe", () => {
  const page = board({ type: "RecordList", props: { ...jobList.props, checkField: "colour" } });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list shows field colour, which acme.fleet.Job does not describe.",
    ),
  );
});

it("refuses a Progress of a field that is not a number", () => {
  const progress = { type: "Progress", props: { ...selectedJob, done: "stops", total: "date" } };
  expect(() =>
    checkManualProcesses([fleet({ processes: [], pages: [job({ progress })] })]),
  ).toThrow(
    new Error(
      "Module acme.fleet: page job element progress shows field date as progress, which is not a number.",
    ),
  );
});

it("refuses a Progress of a field the record port does not describe", () => {
  const progress = { type: "Progress", props: { ...selectedJob, done: "points", total: "date" } };
  expect(() =>
    checkManualProcesses([fleet({ processes: [], pages: [job({ progress })] })]),
  ).toThrow(
    new Error(
      "Module acme.fleet: page job element progress shows field points, which acme.fleet.Job does not describe.",
    ),
  );
});

it("refuses a Progress of a record type the module does not reach", () => {
  const props = { ...selectedJob, recordType: "acme.other.Thing", done: "a", total: "b" };
  const progress = { type: "Progress", props };
  expect(() =>
    checkManualProcesses([fleet({ processes: [], pages: [job({ progress })] })]),
  ).toThrow(
    new Error(
      "Module acme.fleet: page job element progress names record type acme.other.Thing, which has no record port in the module or a module it depends on.",
    ),
  );
});
