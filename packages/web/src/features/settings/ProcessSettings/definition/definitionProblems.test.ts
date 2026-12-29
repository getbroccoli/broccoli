import { expect, it } from "vitest";

import { problemLines } from "./definitionProblems";
import { sampleView } from "./sampleView";

const view = sampleView();

it("says once that a blank draft needs a start and a step, and where to fix it", () => {
  const missing = (about: string) => ({ code: "VALUE_MISSING", stepKey: null, about });
  expect(problemLines([missing("subject"), missing("trigger"), missing("steps")], view)).toEqual([
    { text: "Choose what starts the process.", place: { kind: "start" } },
    { text: "Add at least one step.", place: { kind: "steps" } },
  ]);
});

it("names the step a missing value belongs to", () => {
  const problem = { code: "VALUE_MISSING", stepKey: "unnamed", about: "steps.1.task.title" };
  expect(problemLines([problem], view)).toEqual([
    { text: "Untitled step: say what to do.", place: { kind: "step", key: "unnamed" } },
  ]);
});

it("words a problem between two steps with both titles", () => {
  const problem = { code: "RESULT_NOT_OFFERED", stepKey: "unnamed", about: "check" };
  expect(problemLines([problem], view)[0]!.text).toBe(
    "Untitled step: it waits for an answer that “Check it” does not offer.",
  );
});

it("names the approval a step waits for", () => {
  const problem = { code: "STEP_WAITS_FOR_STEP_TWICE", stepKey: "check", about: "$approval" };
  expect(problemLines([problem], view)[0]!.text).toBe(
    "Check it: it waits for “Approval rule” twice.",
  );
});

it("still says something about a problem it has no words for", () => {
  expect(problemLines([{ code: "NEW_CODE", stepKey: null, about: null }], view)).toEqual([
    { text: "This process cannot run as it is.", place: { kind: "start" } },
  ]);
});
