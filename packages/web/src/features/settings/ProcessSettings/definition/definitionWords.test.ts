import { expect, it } from "vitest";

import { assigneeWords, clauseWords, dayWords, stepTitle, triggerWords } from "./definitionWords";
import { sampleView } from "./sampleView";

const START = { recordDate: "startDate" } as const;
const view = sampleView();

it.each([
  [{ amount: -5, unit: "business_days", from: START }, "5 working days before Start date"],
  [{ amount: 1, unit: "calendar_days", from: "step_start" }, "1 day after the step starts"],
  [{ amount: 0, unit: "calendar_days", from: START }, "on Start date"],
  [{ amount: 0, unit: "calendar_days" }, "on the day the process starts"],
] as const)("words the day %o", (day, words) => {
  expect(dayWords(day, view)).toBe(words);
});

it("names who gets a task, and who does when there is nobody", () => {
  const owner = { kind: "workspace_owner" } as const;
  expect(assigneeWords({ kind: "process_role", role: "it" }, view)).toBe("IT");
  expect(assigneeWords({ kind: "subjects_manager", otherwise: owner }, view)).toBe(
    "Their manager, or else the workspace owner",
  );
});

it("reads conditions with the fields' and answers' own names", () => {
  expect(clauseWords({ field: "late", in: ["Yes"] }, view)).toBe("Late? is Yes");
  expect(clauseWords({ field: "late", notIn: ["Yes", "No"] }, view)).toBe("Late? is not Yes or No");
  expect(clauseWords({ field: "leaves", withinDays: 14 }, view)).toBe(
    "Leaves on is less than 14 days away",
  );
});

it("names a step by its title, or says it has none", () => {
  expect(stepTitle("check", view)).toBe("Check it");
  expect(stepTitle("unnamed", view)).toBe("Untitled step");
});

it("says what starts the process", () => {
  expect(triggerWords(view)).toBe("5 working days before Start date");
});
