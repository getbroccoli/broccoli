import { expect, it } from "vitest";

import { board, fleet } from "#test/support";

import { checkManualProcesses } from "./index";

it("refuses a colour item for a record type that has not turned colours on", () => {
  const page = board();
  const elements = {
    page: { type: "Page", props: { title: "Job" }, slots: { actions: ["menu"] } },
    menu: { type: "Menu", props: {}, children: ["setColour"] },
    setColour: { type: "RecordColour", props: { recordType: "acme.fleet.Job", recordId: "A" } },
  };
  const withItem = { ...page, spec: { root: "page", elements } };

  expect(() => checkManualProcesses([fleet({ processes: [], pages: [withItem] })])).toThrow(
    new Error(
      "Module acme.fleet: page board element setColour shows colour of record type acme.fleet.Job, which does not turn colour on.",
    ),
  );
});
