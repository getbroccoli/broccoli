import { expect, it } from "vitest";

import { board, fleet, garage } from "#test/support";

import { checkManualProcesses } from "./index";

it("refuses attachments on a record type that has not turned them on", () => {
  const page = board({
    type: "Attachments",
    props: { recordType: "acme.fleet.Job", recordId: "A" },
  });
  expect(() => checkManualProcesses([fleet({ processes: [], pages: [page] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element list shows attachments of record type acme.fleet.Job, which does not turn attachments on.",
    ),
  );
});

it("refuses attachments from an undeclared dependency even when its record type turns them on", () => {
  const type = "acme.garage.Truck";
  const recordTypes = { [type]: { ...garage.recordTypes[type]!, attachments: true } };
  const page = board({ type: "Attachments", props: { recordType: type, recordId: "A" } });
  expect(() =>
    checkManualProcesses([fleet({ processes: [], pages: [page] }), { ...garage, recordTypes }]),
  ).toThrow(
    new Error(
      "Module acme.fleet: page board element list names record type acme.garage.Truck, which has no record port in the module or a module it depends on.",
    ),
  );
});
