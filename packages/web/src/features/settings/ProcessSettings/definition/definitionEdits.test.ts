import { describe, expect, it } from "vitest";

import {
  addAnswer,
  addFormField,
  addStep,
  APPROVED,
  chooseAnswers,
  chooseTrigger,
  removeStep,
} from "./definitionEdits";
import { type DefinitionDraft, readDefinition, type TaskStep } from "./processDefinition";

const EMPTY = readDefinition({ trigger: null, roles: [], steps: [], outcome: null });

describe("adding steps", () => {
  it("starts the first step with the process and a later one after the step it is added to", () => {
    const { definition } = addTwoSteps();
    expect(definition.steps.map(({ key, after }) => ({ key, after }))).toEqual([
      { key: "step_1", after: [] },
      { key: "step_2", after: [{ step: "step_1", when: null }] },
    ]);
  });

  it("never gives a new step the key of one still there", () => {
    const { definition } = addTwoSteps();
    expect(addStep(removeStep(definition, "step_1"), null).key).toBe("step_3");
  });
});

it("removes a step from what waited for it and from the approval", () => {
  const { definition } = addTwoSteps();
  const decided: DefinitionDraft = {
    ...definition,
    approval: { steps: ["step_1", "step_2"], needed: 2, approvedBy: APPROVED },
  };
  const left = removeStep(decided, "step_1");
  expect(left.steps).toMatchObject([{ key: "step_2", after: [] }]);
  expect(left.approval).toEqual({ steps: ["step_2"], needed: 1, approvedBy: APPROVED });
});

it("lets the steps after a removed one wait for what it waited for", () => {
  const { definition: two } = addTwoSteps();
  const { definition } = addStep(two, "step_2");
  const approved = { step: "step_1", when: { result: APPROVED } };
  const [first, second, third] = definition.steps;
  const chain = { ...definition, steps: [first!, { ...second!, after: [approved] }, third!] };

  expect(removeStep(chain, "step_2").steps).toMatchObject([
    { key: "step_1", after: [] },
    { key: "step_3", after: [approved] },
  ]);
});

it("drops the approval with its last step", () => {
  const { definition, key } = addStep(EMPTY, null);
  const approval = { steps: [key], needed: "all" as const, approvedBy: APPROVED };
  expect(removeStep({ ...definition, approval }, key).approval).toBeNull();
});

describe("choosing what starts the process", () => {
  const catalog = {
    recordTypes: [
      { type: "employee", label: "Person", dateFields: [{ name: "startDate", label: "Start" }] },
    ],
    events: [{ type: "example.changed", label: "Changed", recordType: "example.item" }],
  };

  it("makes a form about an employee", () => {
    const { trigger, subject } = chooseTrigger(EMPTY, "on_form", catalog);
    expect(trigger).toEqual({ kind: "on_form", about: "person_starting", fields: [] });
    expect(subject).toEqual({ recordType: "employee" });
  });

  it("makes a date trigger on the first record type with a date", () => {
    expect(chooseTrigger(EMPTY, "on_record_date", catalog)).toMatchObject({
      subject: { recordType: "employee" },
      trigger: { recordType: "employee", dateField: "startDate" },
    });
  });

  it("makes an event trigger about the event's record", () => {
    expect(chooseTrigger(EMPTY, "on_event", catalog)).toMatchObject({
      subject: { recordType: "example.item" },
      trigger: { event: "example.changed", run: "after_commit" },
    });
  });
});

it("gives form fields and answers keys that stay theirs", () => {
  const form = { kind: "on_form" as const, about: "person_starting" as const, fields: [] };
  const two = addFormField(addFormField(form));
  const kept = { ...two, fields: two.fields.slice(1) };
  expect(addFormField(kept).fields.map(({ key }) => key)).toEqual(["field_2", "field_3"]);

  const { definition } = addStep(EMPTY, null);
  const { task } = definition.steps[0] as TaskStep;
  const answered = chooseAnswers(task, "own")!;
  expect(addAnswer(answered).options.map(({ code }) => code)).toEqual([
    "answer_1",
    "answer_2",
    "answer_3",
  ]);
});

function addTwoSteps() {
  const first = addStep(EMPTY, null);
  return addStep(first.definition, first.key);
}
