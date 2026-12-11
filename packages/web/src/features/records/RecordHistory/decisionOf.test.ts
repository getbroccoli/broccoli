import { expect, it } from "vitest";

import { decisionOf } from "./historyLines";

it("names who decided and the outcome the run gave", () => {
  const line = {
    cause: {
      kind: "PROCESS_RUN",
      processRun: {
        processName: "Manager approval",
        outcome: { label: "Rejected", decidedBy: { firstName: "Mia", lastName: "Chen" } },
      },
    },
  };

  expect(decisionOf(line)).toEqual({ decidedBy: "Mia Chen", label: "Rejected" });
});

it("reads no decision for a process run that gave no outcome", () => {
  const line = {
    cause: { kind: "PROCESS_RUN", processRun: { processName: "Manager approval", outcome: null } },
  };

  expect(decisionOf(line)).toBeNull();
});

it("reads no decision for a change no process run caused", () => {
  expect(decisionOf({ cause: { kind: "EDITED_DIRECTLY" } })).toBeNull();
});

it("leaves the decider empty once the person who decided is removed", () => {
  const line = {
    cause: {
      kind: "PROCESS_RUN",
      processRun: {
        processName: "Manager approval",
        outcome: { label: "Rejected", decidedBy: null },
      },
    },
  };

  expect(decisionOf(line)).toEqual({ decidedBy: null, label: "Rejected" });
});
