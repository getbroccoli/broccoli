import { expect, it } from "vitest";

import { decisionOf } from "./historyLines";

it("names who decided and the outcome the run gave", () => {
  const line = {
    occurredAt: "2026-12-11T10:00:00.453Z",
    cause: {
      kind: "PROCESS_RUN",
      processRun: {
        processName: "Manager approval",
        outcome: {
          label: "Rejected",
          decidedAt: "2026-12-11T10:00:00.453Z",
          decidedBy: { firstName: "Mia", lastName: "Chen" },
        },
      },
    },
  };

  expect(decisionOf(line)).toEqual({ decidedBy: "Mia Chen", label: "Rejected" });
});

it("reads the decision on the run's change at the moment it gave the outcome only", () => {
  const outcome = {
    label: "Approved",
    decidedAt: "2026-12-11T10:00:00.453Z",
    decidedBy: { firstName: "Mia", lastName: "Chen" },
  };
  const created = {
    occurredAt: "2026-12-09T08:30:00.408Z",
    cause: {
      kind: "PROCESS_RUN",
      processRun: { processName: "Manager approval", outcome },
    },
  };
  const decided = {
    occurredAt: "2026-12-11T10:00:00.453Z",
    cause: {
      kind: "PROCESS_RUN",
      processRun: { processName: "Manager approval", outcome },
    },
  };

  expect(decisionOf(created)).toBeNull();
  expect(decisionOf(decided)).toEqual({ decidedBy: "Mia Chen", label: "Approved" });
});

it("reads no decision for a process run that gave no outcome", () => {
  const line = {
    occurredAt: "2026-12-11T10:00:00.453Z",
    cause: { kind: "PROCESS_RUN", processRun: { processName: "Manager approval", outcome: null } },
  };

  expect(decisionOf(line)).toBeNull();
});

it("reads no decision for a change no process run caused", () => {
  expect(
    decisionOf({ occurredAt: "2026-12-11T10:00:00.453Z", cause: { kind: "EDITED_DIRECTLY" } }),
  ).toBeNull();
});

it("leaves the decider empty once the person who decided is removed", () => {
  const line = {
    occurredAt: "2026-12-11T10:00:00.453Z",
    cause: {
      kind: "PROCESS_RUN",
      processRun: {
        processName: "Manager approval",
        outcome: {
          label: "Rejected",
          decidedAt: "2026-12-11T10:00:00.453Z",
          decidedBy: null,
        },
      },
    },
  };

  expect(decisionOf(line)).toEqual({ decidedBy: null, label: "Rejected" });
});
