import { expect, it } from "vitest";
import type { AssigneeRule, EventProcessDeclaration } from "@getbroccoli/sdk/processes";

import { fleet } from "#test/support";
import { checkManualProcesses } from "./index";

it.each([{ kind: "boss" }, { kind: "record_employee" }])(
  "refuses the malformed page assignee %j at startup",
  (assignee) => {
    const journey: EventProcessDeclaration = {
      key: "job-journey",
      trigger: { kind: "on_event", event: "acme.fleet.job_updated" },
      subject: { recordType: "acme.fleet.Job" },
      steps: [
        {
          kind: "page",
          page: "job",
          key: "journey",
          results: ["back"],
          assignee: assignee as unknown as AssigneeRule,
        },
      ],
    };

    expect(() =>
      checkManualProcesses([fleet({ processes: [journey] })], {}, triggeringEvents),
    ).toThrow(
      new Error(
        "Module acme.fleet: process job-journey step journey has an assignee rule the engine does not know.",
      ),
    );
  },
);

const triggeringEvents = {
  "acme.fleet.job_updated": {
    recordType: "acme.fleet.Job",
    recordIds: () => ["job-1"],
    payloadFor: (payload: unknown) => payload,
  },
};
