import { assert, expect, it } from "vitest";

import type { CheckedPageStep } from "./checkManualProcesses";
import { createScreenRuns, ownerOf, type ScreenRuns, type ScreenRunStarter } from "./index";

it("keeps a stored visitor run and drops the least recently used unsaved run", () => {
  const runs = runsWithSequentialIds();
  const starter = visitor("first");
  const owner = ownerOf(starter);
  const stored = planSave(runs, starter);
  runs.commit(stored, new Map(), "public_visitor");
  const pending = planSave(runs, starter);
  const older = runs.start(starter, savingSteps, null).screenRunId;
  const newer = runs.start(starter, savingSteps, null).screenRunId;
  for (let i = 4; i < 1000; i++) runs.start(starter, savingSteps, null);
  runs.currentVisit(owner, older);

  runs.start(starter, savingSteps, null);

  expect(runs.currentVisit(owner, stored.screenRunId)).not.toBeNull();
  expect(runs.currentVisit(owner, newer)).toBeNull();
  expect(runs.currentVisit(owner, older)).not.toBeNull();
  runs.release(pending);
  expect(runs.currentVisit(owner, pending.screenRunId)).not.toBeNull();
});

it("refuses a new public run when every run is stored or saving", () => {
  const runs = runsWithSequentialIds();
  const starter = visitor("first");
  for (let i = 1; i < 1000; i++) {
    runs.commit(planSave(runs, starter), new Map(), "public_visitor");
  }
  planSave(runs, starter);

  expect(() => runs.start(starter, savingSteps, null)).toThrowError(
    expect.objectContaining({
      name: "ApplicationError",
      code: "UNAVAILABLE",
      message: "This form is busy: try again shortly.",
    }),
  );
});

it("reports that a visitor's current visit is saving when its result is given again", () => {
  const runs = runsWithSequentialIds();
  const starter = visitor("first");
  const change = planSave(runs, starter);

  expect(runs.giveResult(ownerOf(starter), change.screenRunId, saveAnswer).outcome).toBe(
    "visit_saving",
  );
});

it("refuses a different visit number while the visitor's current visit is saving", () => {
  const runs = runsWithSequentialIds();
  const starter = visitor("first");
  const change = planSave(runs, starter);

  expect(
    runs.giveResult(ownerOf(starter), change.screenRunId, { ...saveAnswer, visit: 2 }).outcome,
  ).toBe("visit_not_open");
});

it("opens the next page when the oldest run commits after the user opens 20 more runs", () => {
  const runs = runsWithSequentialIds();
  const change = planSave(runs, ana);
  for (let i = 0; i < 20; i++) runs.start(ana, savingSteps, null);

  expect(runs.commit(change, new Map(), "employee")).toMatchObject({
    outcome: "visit_opened",
    visit: { number: 3, step: { key: "thanks" } },
  });
});

it("drops the least recently used run without a pending save", () => {
  const runs = runsWithSequentialIds();
  planSave(runs, ana);
  const second = runs.start(ana, savingSteps, null).screenRunId;
  const third = runs.start(ana, savingSteps, null).screenRunId;
  for (let i = 4; i <= 20; i++) runs.start(ana, savingSteps, null);
  expect(runs.currentVisit("ana", second)).not.toBeNull();

  runs.start(ana, savingSteps, null);

  expect(runs.currentVisit("ana", third)).toBeNull();
  expect(runs.currentVisit("ana", second)).not.toBeNull();
});

it("refuses a new run when all 20 open runs have pending saves", () => {
  const runs = runsWithSequentialIds();
  for (let i = 0; i < 20; i++) planSave(runs, ana);

  expect(() => runs.start(ana, savingSteps, null)).toThrowError(
    expect.objectContaining({
      name: "ApplicationError",
      code: "UNAVAILABLE",
      message: "Too many saves are still going: try again shortly.",
    }),
  );
});

const ana = { userId: "ana", employeeId: "employee-ana" };
const saveAnswer = { visit: 1, result: "save", state: {} };
const savingSteps = [
  pageStep("request", { save: "save" }),
  { key: "save", action: { name: "test.save", params: {} }, next: "thanks" },
  pageStep("thanks", { done: null }),
];

function pageStep(key: string, next: CheckedPageStep["next"]): CheckedPageStep {
  return {
    key,
    next,
    values: {},
    assignee: null,
    page: {
      title: key,
      spec: {
        root: "page",
        elements: { page: { type: "Page", props: { title: key }, children: [] } },
      },
    },
  };
}

function runsWithSequentialIds() {
  let sequence = 0;
  return createScreenRuns({
    now: () => new Date(sequence),
    newId: () => String(++sequence),
    canonicalId: (_type, id) => id,
  });
}

function visitor(visitorId: string) {
  return { publicVisitor: { visitorId, processId: "example/request" } };
}

function planSave(runs: ScreenRuns, starter: ScreenRunStarter) {
  const { screenRunId } = runs.start(starter, savingSteps, null);
  const plan = runs.giveResult(ownerOf(starter), screenRunId, saveAnswer);
  assert(plan.outcome === "change_planned");
  return plan.change;
}
