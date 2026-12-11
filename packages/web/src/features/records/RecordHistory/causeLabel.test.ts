import { expect, it } from "vitest";

import { causeLabel, historyCauses } from "./historyLines";

it("leaves a direct edit without a label", () => {
  expect(causeLabel({ kind: "EDITED_DIRECTLY" })).toBeNull();
});

it("labels a file import as Import", () => {
  expect(causeLabel({ kind: "ADDED_FROM_IMPORT" })).toBe("Import");
});

it("labels demo data as Added with demo", () => {
  expect(causeLabel({ kind: "ADDED_WITH_DEMO" })).toBe("Added with demo");
});

it("labels an unknown cause in sentence case", () => {
  expect(causeLabel({ kind: "APPLIED_SCHEDULED_CHANGE" })).toBe("Applied scheduled change");
});

it("names a cause a module added, whether the build runs the module or not", () => {
  historyCauses.add("leave", { LEAVE_TURNED_ON: "Leave turned on" });

  expect(causeLabel({ kind: "LEAVE_TURNED_ON" })).toBe("Leave turned on");
});

it("names a process-run cause by its run's process", () => {
  expect(
    causeLabel({ kind: "PROCESS_RUN", processRun: { processName: "Manager approval" } }),
  ).toBe("Manager approval");
});

it("keeps a process-run cause's words when its run is unknown", () => {
  expect(causeLabel({ kind: "PROCESS_RUN" })).toBe("Process run");
});
