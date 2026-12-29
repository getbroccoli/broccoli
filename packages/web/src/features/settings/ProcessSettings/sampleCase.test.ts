import { expect, it } from "vitest";

import { answerWith, editedCaseOf, sampleCaseOf } from "./sampleCase";
import { readDefinition } from "./definition";
import { sampleView } from "./definition/sampleView";

const TODAY = "2027-03-01";

it("makes up a date for every record date the process counts from", () => {
  expect(sampleCaseOf(sampleView(), TODAY)).toMatchObject({
    day: TODAY,
    recordDates: { startDate: "2027-03-31" },
  });
});

it("fills the form's fields, so the example starts at once", () => {
  const view = sampleView();
  const fields = [{ key: "late", label: "Late?", kind: "choice" as const, required: true }];
  const trigger = { kind: "on_form" as const, about: "person_starting" as const, fields };
  const form = { ...view, definition: { ...view.definition, trigger } };
  expect(sampleCaseOf(form, TODAY).values).toEqual({ late: "Yes", leaves: "2027-03-31" });
});

it("gives an event the values its conditions ask for", () => {
  const view = sampleView();
  const { trigger } = readDefinition({
    trigger: {
      kind: "on_event",
      event: "example.changed",
      when: [{ field: "late", notIn: ["Yes"] }],
      run: "after_commit",
    },
    steps: [],
  });
  const event = { ...view, definition: { ...view.definition, trigger } };
  expect(sampleCaseOf(event, TODAY).values).toMatchObject({ late: "No" });
});

it("keeps earlier answers when a step's second task is answered", () => {
  const once = answerWith({}, { stepKey: "check", attempt: 1 }, "failed");
  expect(answerWith(once, { stepKey: "check", attempt: 2 }, "works")).toEqual({
    check: ["failed", "works"],
  });
});

it("keeps a repeated step's first task done when its second is left open", () => {
  expect(answerWith({}, { stepKey: "repair", attempt: 2 }, null)).toEqual({
    repair: ["done", null],
  });
});

it("drops a value given to a question that was removed since", () => {
  const sample = sampleCaseOf(sampleView(), TODAY);
  const edits = { firstName: "Sam", recordDates: { startDate: "2027-05-03", gone: "2027-01-01" } };
  expect(editedCaseOf(sample, edits)).toMatchObject({
    firstName: "Sam",
    recordDates: { startDate: "2027-05-03" },
  });
  expect(editedCaseOf(sample, edits).recordDates).not.toHaveProperty("gone");
});
