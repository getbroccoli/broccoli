import { describe, expect, it } from "vitest";

import {
  addAnswer,
  addFormField,
  addRole,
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
  expect(left.approval).toEqual({ steps: ["step_2"], needed: "all", approvedBy: APPROVED });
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

it("never gives a new question the key a condition or a text still names", () => {
  const { definition } = addStep(EMPTY, null);
  const [step] = definition.steps as TaskStep[];
  const task = { ...step!.task, title: "Set up {event.field_2}" };
  const onlyWhen = [{ field: "field_1", in: ["Yes"] }];
  const naming = { ...definition, steps: [{ ...step!, task, onlyWhen }] };
  const form = { kind: "on_form" as const, about: "person_starting" as const, fields: [] };
  expect(addFormField(naming, form).fields.map(({ key }) => key)).toEqual(["field_3"]);
});

it("never gives a new role the key a step still names", () => {
  const { definition } = addStep(EMPTY, null);
  const [step] = definition.steps as TaskStep[];
  const task = { ...step!.task, assignee: { kind: "process_role" as const, role: "role_1" } };
  const naming = { ...definition, steps: [{ ...step!, task }] };
  expect(addRole(naming).roles.map(({ key }) => key)).toEqual(["role_2"]);
});

it("never gives a new answer the code a later step still waits for", () => {
  const { definition } = addTwoSteps();
  const [first, second] = definition.steps as TaskStep[];
  const form = chooseAnswers(definition, first!.task, "own")!;
  const waiting = { ...second!, after: [{ step: "step_1", when: { result: "answer_3" } }] };
  const naming = { ...definition, steps: [first!, waiting] };
  expect(addAnswer(naming, form).options.map(({ code }) => code)).toEqual([
    "answer_1",
    "answer_2",
    "answer_4",
  ]);
});

it("never gives new answers the codes of a step's earlier ones", () => {
  const { definition } = addTwoSteps();
  const [first, second] = definition.steps as TaskStep[];
  const waiting = { ...second!, after: [{ step: "step_1", when: { result: "answer_1" } }] };
  const naming = { ...definition, steps: [first!, waiting] };
  expect(chooseAnswers(naming, first!.task, "own")?.options.map(({ code }) => code)).toEqual([
    "answer_2",
    "answer_3",
  ]);
});

function addTwoSteps() {
  const first = addStep(EMPTY, null);
  return addStep(first.definition, first.key);
}
