import type { RecordType } from "@getbroccoli/sdk/records";
import { expect, it } from "vitest";

import { recordPageRoute } from "./recordPageRoute";
import type { CheckedAppPage } from "./checkAppPages";

const JOB = "acme.fleet.Job" as RecordType;

function page(path: string, many: boolean): CheckedAppPage {
  return {
    moduleId: "acme.fleet",
    path,
    segments: [
      { kind: "static", text: "jobs" },
      { kind: "param", name: "job" },
    ],
    recordParams: { job: { recordType: "acme.fleet.Job", field: null, label: "Job", many } },
  } as unknown as CheckedAppPage;
}

it("opens a record on the page addressing it by id, not on one listing records", () => {
  const byId = page("/jobs/:job", false);

  expect(recordPageRoute([page("/jobs/selected/:job", true), byId], JOB)?.page).toBe(byId);
});

it("opens no record on a page that only lists records", () => {
  expect(recordPageRoute([page("/jobs/selected/:job", true)], JOB)).toBeNull();
});
