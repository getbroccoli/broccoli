import { assert, expect, it } from "vitest";

import type { CheckedPageStep } from "./checkManualProcesses";
import { createScreenRuns } from "./index";

it("counts a kept value's name even when its value is null", () => {
  const runs = createScreenRuns(clock);
  const name = "x".repeat(128 * 1024);
  const { screenRunId } = runs.start(ana, [{ ...board, values: { [name]: selection } }], null);
  const result = runs.giveResult("ana", screenRunId, {
    visit: 1,
    result: "open",
    state: { picked: null },
  });
  expect(result.outcome).toBe("value_limit_reached");
});

it("counts an action-created id a continuing run keeps toward its value budget", () => {
  const runs = createScreenRuns(clock);
  const create = { key: "create", action: { name: "test.createJob", params: {} }, next: "board" };
  const { screenRunId } = runs.start(
    ana,
    [{ ...board, next: { ...board.next, create: "create" } }, create],
    null,
  );
  const plan = runs.giveResult("ana", screenRunId, { visit: 1, result: "create", state: {} });
  assert(plan.outcome === "change_planned");
  // Leave room for the JSON keys and null on the first save.
  const longId = "x".repeat(128 * 1024 - 128);
  expect(runs.commit(plan.change, new Map([[2, longId]]))).toMatchObject({
    outcome: "visit_opened",
    visit: { number: 3 },
  });

  const next = runs.giveResult("ana", screenRunId, {
    visit: 3,
    result: "open",
    state: { picked: "y".repeat(256) },
  });
  expect(next.outcome).toBe("value_limit_reached");
});

const ana = { userId: "ana", employeeId: null };
const selection = { path: "/picked", recordType: "acme.fleet.Job", selected: true } as const;
const board: CheckedPageStep = {
  key: "board",
  assignee: null,
  page: {
    title: "Jobs",
    spec: {
      root: "page",
      elements: { page: { type: "Page", props: { title: "Jobs" }, children: [] } },
    },
  },
  next: { open: "board" },
  values: { jobId: selection },
};
const clock = {
  now: () => new Date(0),
  newId: () => "run",
  canonicalId: (_type: string, id: string) => id,
};
