import { assert, expect, it } from "vitest";

import type { CheckedPageStep } from "./checkManualProcesses";
import { createScreenRuns } from "./index";

it("opens the first visit with the run id, subject and viewer", () => {
  const runs = createScreenRuns(clock);
  expect(runs.start(ana, steps, "subject-1")).toEqual({
    screenRunId: "run-1",
    number: 1,
    step: board,
    state: { run: { subject: "subject-1" }, me: "employee-ana", steps: {} },
  });
});

it("closes a screen run only once", () => {
  const runs = createScreenRuns(clock);
  const id = runs.start(ana, steps, null).screenRunId;

  expect(runs.close("ana", id)).toBe(true);
  expect(runs.close("ana", id)).toBe(false);
});

it("keeps a screen run for its starter when someone else tries to close it", () => {
  const runs = createScreenRuns(clock);
  const id = runs.start(ana, steps, null).screenRunId;

  expect(runs.close("sam", id)).toBe(false);
  expect(runs.close("ana", id)).toBe(true);
});

it.for([
  { elapsed: 24 * 60 * 60 * 1000 - 1, closed: true },
  { elapsed: 24 * 60 * 60 * 1000, closed: false },
])("checks expiry after $elapsed milliseconds of inactivity", ({ elapsed, closed }) => {
  let now = 0;
  const runs = createScreenRuns({ ...clock, now: () => new Date(now) });
  const id = runs.start(ana, steps, null).screenRunId;

  now += elapsed;
  expect(runs.close("ana", id)).toBe(closed);
});

it("drops the oldest of a user's runs when they open a 21st", () => {
  const runs = runsWithSequentialIds();
  const first = runs.start(ana, steps, null).screenRunId;
  const second = runs.start(ana, steps, null).screenRunId;
  for (let i = 3; i <= 21; i++) runs.start(ana, steps, null);

  expect(runs.close("ana", first)).toBe(false);
  expect(runs.close("ana", second)).toBe(true);
});

it("keeps another user's run when one user opens 21 runs", () => {
  const runs = runsWithSequentialIds();
  const samsRun = runs.start({ userId: "sam", employeeId: null }, steps, null).screenRunId;
  for (let i = 0; i < 21; i++) runs.start(ana, steps, null);

  expect(runs.close("sam", samsRun)).toBe(true);
});

it("opens the second visit with the selected job id in canonical form", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);

  expect(runs.giveResult("ana", screenRunId, openJob)).toEqual({
    outcome: "visit_opened",
    visit: {
      screenRunId,
      number: 2,
      step: job,
      state: {
        run: { subject: null },
        me: "employee-ana",
        steps: { board: { values: { jobId: "job-a" } } },
      },
    },
  });
});

it("keeps a value named __proto__ as an own property of the visit's state", () => {
  const runs = createScreenRuns(clock);
  const name = "__proto__";
  const values = { [name]: { path: "/selected/jobId", recordType: "acme.fleet.Job" } };
  const { screenRunId } = runs.start(ana, [{ ...board, values }, job], null);
  const result = runs.giveResult("ana", screenRunId, openJob);

  assert(result.outcome === "visit_opened");
  const boardValues = result.visit.state.steps.board!.values;
  expect(Object.hasOwn(boardValues, name)).toBe(true);
  expect(boardValues[name]).toBe("job-a");
});

it("opens the board again at visit three when the job gives Back", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);
  runs.giveResult("ana", screenRunId, openJob);

  expect(runs.giveResult("ana", screenRunId, back)).toMatchObject({
    outcome: "visit_opened",
    visit: {
      number: 3,
      step: board,
      state: { steps: { board: { values: { jobId: "job-a" } }, job: { values: {} } } },
    },
  });
});

it("replaces the board's latest value when another job is picked", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);
  runs.giveResult("ana", screenRunId, openJob);
  runs.giveResult("ana", screenRunId, back);

  expect(
    runs.giveResult("ana", screenRunId, {
      visit: 3,
      result: "open",
      state: { selected: { jobId: "JOB-B" } },
    }),
  ).toMatchObject({
    outcome: "visit_opened",
    visit: { number: 4, state: { steps: { board: { values: { jobId: "job-b" } } } } },
  });
});

it.for([{}, { selected: { jobId: undefined } }, { selected: { jobId: null } }])(
  "returns a null job id for an empty selection %j",
  (state) => {
    const runs = createScreenRuns(clock);
    const { screenRunId } = runs.start(ana, steps, null);

    expect(runs.giveResult("ana", screenRunId, { ...openJob, state })).toMatchObject({
      outcome: "visit_opened",
      visit: { state: { steps: { board: { values: { jobId: null } } } } },
    });
  },
);

it("requires a loaded form value for Save and keeps an omitted value as null for Back", () => {
  const runs = createScreenRuns(clock);
  const form = {
    ...job,
    next: { save: "save", back: "board" },
    values: { driver: { path: "/form/driver", recordType: "employee" } },
  };
  const action = { name: "test.save", params: { driver: { $step: "job.values.driver" } } };
  const save = { key: "save", action, next: "board" };
  const { screenRunId } = runs.start(ana, [form, save, board], null);
  const visit = { visit: 1, state: {} };

  expect(runs.giveResult("ana", screenRunId, { ...visit, result: "save" })).toEqual({
    outcome: "value_missing",
    value: "driver",
  });
  expect(runs.giveResult("ana", screenRunId, { ...visit, result: "back" })).toMatchObject({
    outcome: "visit_opened",
    visit: { state: { steps: { job: { values: { driver: null } } } } },
  });
});

it("refuses a stale visit and still accepts the open visit's result", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);
  runs.giveResult("ana", screenRunId, openJob);

  expect(runs.giveResult("ana", screenRunId, { ...back, visit: 1 })).toEqual({
    outcome: "visit_not_open",
  });
  expect(runs.giveResult("ana", screenRunId, back)).toMatchObject({
    outcome: "visit_opened",
    visit: { number: 3 },
  });
});

it("refuses a replay even after returning to the same step", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);
  runs.giveResult("ana", screenRunId, openJob);
  runs.giveResult("ana", screenRunId, back);

  expect(runs.giveResult("ana", screenRunId, openJob)).toEqual({ outcome: "visit_not_open" });
});

it("refuses a result the board does not offer", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);

  expect(runs.giveResult("ana", screenRunId, { ...openJob, result: "reassign" })).toEqual({
    outcome: "result_not_offered",
  });
});

it.for([42, "not-a-job"])("names the refused jobId for selection %j", (jobId) => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);

  expect(
    runs.giveResult("ana", screenRunId, { ...openJob, state: { selected: { jobId } } }),
  ).toEqual({ outcome: "value_refused", value: "jobId" });
  expect(runs.giveResult("ana", screenRunId, openJob)).toMatchObject({
    outcome: "visit_opened",
    visit: { number: 2 },
  });
});

it("hides another user's run when giving a result", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);

  expect(runs.giveResult("sam", screenRunId, openJob)).toEqual({ outcome: "screen_run_not_found" });
});

it("ends the run on a terminal result", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);

  expect(runs.giveResult("ana", screenRunId, { visit: 1, result: "done", state: {} })).toEqual({
    outcome: "screen_run_ended",
    screenRunId,
  });
  expect(runs.close("ana", screenRunId)).toBe(false);
});

it("ends the run when a terminal result exceeds the retained size limit", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);
  const state = { selected: { jobId: "JOB-" + "x".repeat(128 * 1024) } };

  expect(runs.giveResult("ana", screenRunId, { visit: 1, result: "done", state })).toEqual({
    outcome: "screen_run_ended",
    screenRunId,
  });
});

it("refuses to open visit 1001", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, [{ ...board, next: { refresh: "board" } }], null);
  for (let visit = 1; visit < 1000; visit++) {
    expect(
      runs.giveResult("ana", screenRunId, { visit, result: "refresh", state: {} }),
    ).toMatchObject({
      outcome: "visit_opened",
      visit: { number: visit + 1 },
    });
  }
  expect(
    runs.giveResult("ana", screenRunId, { visit: 1000, result: "refresh", state: {} }),
  ).toEqual({ outcome: "visit_limit_reached" });
});

it("refuses values beyond the run's retained size and keeps the visit open", () => {
  const runs = createScreenRuns(clock);
  const { screenRunId } = runs.start(ana, steps, null);
  const state = { selected: { jobId: "JOB-" + "x".repeat(128 * 1024) } };

  expect(runs.giveResult("ana", screenRunId, { ...openJob, state })).toEqual({
    outcome: "value_limit_reached",
  });
  expect(runs.giveResult("ana", screenRunId, openJob)).toMatchObject({
    outcome: "visit_opened",
    visit: { number: 2 },
  });
});

it("counts an action-created id a continuing run keeps toward its value budget", () => {
  const runs = createScreenRuns({ ...clock, canonicalId: (_type, id) => id });
  const create = { key: "create", action: { name: "test.createJob", params: {} }, next: "board" };
  const first = { ...board, next: { ...board.next, create: "create" } };
  const { screenRunId } = runs.start(ana, [first, create, job], null);
  const plan = runs.giveResult("ana", screenRunId, { visit: 1, result: "create", state: {} });
  assert(plan.outcome === "change_planned");
  const longId = "x".repeat(128 * 1024);
  expect(runs.commit(plan.change, new Map([[2, longId]]))).toMatchObject({
    outcome: "visit_opened",
    visit: { number: 3 },
  });

  const next = runs.giveResult("ana", screenRunId, { ...openJob, visit: 3 });
  expect(next.outcome).toBe("value_limit_reached");
});

it("keeps a run open for a day after its latest result", () => {
  let now = 0;
  const runs = createScreenRuns({ ...clock, now: () => new Date(now) });
  const { screenRunId } = runs.start(ana, steps, null);
  now = 23 * 60 * 60 * 1000;
  expect(runs.giveResult("ana", screenRunId, openJob)).toMatchObject({ outcome: "visit_opened" });

  now = 24 * 60 * 60 * 1000 + 1;
  expect(runs.giveResult("ana", screenRunId, back)).toMatchObject({
    outcome: "visit_opened",
    visit: { number: 3 },
  });
});

it("refuses a result on a run idle for a day", () => {
  let now = 0;
  const runs = createScreenRuns({ ...clock, now: () => new Date(now) });
  const { screenRunId } = runs.start(ana, steps, null);
  now = 24 * 60 * 60 * 1000;
  expect(runs.giveResult("ana", screenRunId, openJob)).toEqual({ outcome: "screen_run_not_found" });
});

const ana = { userId: "ana", employeeId: "employee-ana" };
const openJob = { visit: 1, result: "open", state: { selected: { jobId: "JOB-A" } } };
const back = { visit: 2, result: "back", state: {} };
const board: CheckedPageStep = {
  key: "board",
  page: {
    title: "Jobs",
    spec: {
      root: "page",
      elements: { page: { type: "Page", props: { title: "Jobs" }, children: [] } },
    },
  },
  next: { open: "job", done: null },
  values: { jobId: { path: "/selected/jobId", recordType: "acme.fleet.Job", selected: true } },
};
const job: CheckedPageStep = {
  key: "job",
  page: {
    title: "Job",
    spec: {
      root: "page",
      elements: { page: { type: "Page", props: { title: "Job" }, children: [] } },
    },
  },
  next: { back: "board" },
  values: {},
};
const steps = [board, job];
const clock = {
  now: () => new Date(0),
  newId: () => "run-1",
  canonicalId: (type: string, id: string) =>
    type === "acme.fleet.Job" && id.startsWith("JOB-") ? id.toLowerCase() : null,
};

function runsWithSequentialIds() {
  let sequence = 0;
  return createScreenRuns({
    ...clock,
    now: () => new Date(sequence),
    newId: () => String(++sequence),
  });
}
