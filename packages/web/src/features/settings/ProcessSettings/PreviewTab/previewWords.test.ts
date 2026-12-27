import { expect, it } from "vitest";

import { sampleView } from "../definition/sampleView";
import { personWords, stepWords, whoWords, whyLines } from "./previewWords";

const CONTEXT = {
  view: sampleView(),
  firstName: "Alex",
  nameOf: (id: string) => (id === "ben" ? "Ben Okafor" : undefined),
};

it("names a made-up manager after the person", () => {
  expect(personWords("sample:manager", CONTEXT)).toBe("Alex’s manager");
});

it("says why a real person was chosen", () => {
  const assignedByJson = { kind: "subjects_manager" };
  expect(whoWords({ assigneeId: "ben", assignedByJson }, CONTEXT)).toBe(
    "Ben Okafor (Their manager)",
  );
});

it("says a skipped step has nobody to do it", () => {
  const step = {
    __typename: "ProcessPreviewStep" as const,
    stepKey: "check",
    status: "STEP_SKIPPED" as const,
    skipReason: "NO_ASSIGNEE_FOR_STEP" as const,
    waitsFor: [],
  };
  expect(stepWords(step, CONTEXT.view)).toBe("Skipped: there is nobody to do it.");
});

it("says what the approval came to, not which step was answered", () => {
  const cause = { __typename: "ProcessPreviewCause" as const, stepKey: "$approval" };
  const startedBy = [{ ...cause, result: "approved" }];
  expect(whyLines({ stepKey: "check", startedBy }, CONTEXT)).toEqual([
    "The approval ended as approved.",
  ]);
  const step = {
    __typename: "ProcessPreviewStep" as const,
    stepKey: "check",
    status: "STEP_WAITING_TO_START" as const,
    skipReason: null,
    waitsFor: [{ ...cause, result: null }],
  };
  expect(stepWords(step, CONTEXT.view)).toBe(
    "Has not started: it waits for the approval to be decided.",
  );
});

it("names the condition that did not hold", () => {
  const { view } = CONTEXT;
  const [check, ...others] = view.definition.steps;
  const steps = [{ ...check!, onlyWhen: [{ field: "late", in: ["Yes"] }] }, ...others];
  const step = {
    __typename: "ProcessPreviewStep" as const,
    stepKey: "check",
    status: "STEP_SKIPPED" as const,
    skipReason: "CONDITION_NOT_MET" as const,
    waitsFor: [],
  };
  expect(stepWords(step, { ...view, definition: { ...view.definition, steps } })).toBe(
    "Skipped: it only starts when Late? is Yes.",
  );
});
