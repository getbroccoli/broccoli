import { assert, expect, it } from "vitest";

import type { CheckedPageStep } from "./checkManualProcesses";
import { createScreenRuns, ownerOf, type ScreenRuns, type ScreenRunStarter } from "./index";

it.for(["commit", "release"] as const)(
  "limits a public process to five saves and accepts a retry after %s",
  (settle) => {
    const runs = runsWithSequentialIds();
    const pending = fiveVisitorSaves(runs);
    const sixth = visitor("6");
    const { screenRunId } = runs.start(sixth, savingSteps, null);
    const submit = () => runs.giveResult(ownerOf(sixth), screenRunId, saveAnswer);

    expect(submit().outcome).toBe("save_limit_reached");
    if (settle === "commit") runs.commit(pending[0]!, new Map(), "public_visitor");
    else runs.release(pending[0]!);
    expect(submit().outcome).toBe("change_planned");
  },
);

it("allows a visitor to save while another public process has five pending saves", () => {
  const runs = runsWithSequentialIds();
  fiveVisitorSaves(runs);
  const other = visitor("1", "example/other");
  const { screenRunId } = runs.start(other, savingSteps, null);

  expect(runs.giveResult(ownerOf(other), screenRunId, saveAnswer).outcome).toBe("change_planned");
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

function visitor(visitorId: string, processId = "example/request") {
  return { publicVisitor: { visitorId, processId } };
}

function planSave(runs: ScreenRuns, starter: ScreenRunStarter) {
  const { screenRunId } = runs.start(starter, savingSteps, null);
  const plan = runs.giveResult(ownerOf(starter), screenRunId, saveAnswer);
  assert(plan.outcome === "change_planned");
  return plan.change;
}

function fiveVisitorSaves(runs: ScreenRuns) {
  return Array.from({ length: 5 }, (_, i) => planSave(runs, visitor(String(i + 1))));
}
