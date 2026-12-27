import { expect, it } from "vitest";

import { checkDraft } from "./draftCheck";
import type { ProcessCatalog } from "./processDefinition";

const STEP = {
  key: "prepare",
  kind: "task",
  after: [],
  task: {
    assignee: { kind: "subject" },
    title: "Prepare the laptop",
    description: null,
    due: { amount: 0, unit: "calendar_days" },
    resultForm: null,
  },
};
const DRAFT = {
  subject: { recordType: "employee" },
  trigger: { kind: "on_form", about: "person_starting", fields: [] },
  steps: [STEP],
  outcome: null,
};
const CATALOG: ProcessCatalog = {
  recordTypes: { employee: { dateFields: ["startDate"] } },
  triggeringEvents: {},
  actions: {},
};

it("accepts a draft that can be published", () => {
  expect(checkDraft(DRAFT, CATALOG)).toMatchObject({ definition: DRAFT, problems: [] });
});

it("names the step a value is missing from", () => {
  const untitled = { ...STEP, task: { ...STEP.task, title: "" } };

  expect(checkDraft({ ...DRAFT, steps: [untitled] }, CATALOG).problems).toEqual([
    { code: "VALUE_MISSING", stepKey: "prepare", about: "steps.0.task.title" },
  ]);
});

it("refuses an empty draft and values that are no draft at all", () => {
  expect(checkDraft({ ...DRAFT, steps: [] }, CATALOG).problems).toEqual([
    { code: "VALUE_MISSING", stepKey: null, about: "steps" },
  ]);
  expect(checkDraft(null, CATALOG).problems).not.toEqual([]);
});

it("names every problem at once", () => {
  const steps = [
    { ...STEP, after: ["gone"] },
    {
      ...STEP,
      key: "test",
      task: { ...STEP.task, assignee: { kind: "process_role", role: "it" } },
    },
  ];

  expect(checkDraft({ ...DRAFT, steps }, CATALOG).problems).toEqual([
    { code: "STEP_WAITS_FOR_UNKNOWN_STEP", stepKey: "prepare", about: "gone" },
    { code: "ROLE_UNKNOWN", stepKey: "test", about: "it" },
  ]);
});

it("refuses an event no module registers", () => {
  const trigger = { kind: "on_event", event: "gone.event", run: "after_commit" };

  expect(checkDraft({ ...DRAFT, trigger }, CATALOG).problems).toEqual([
    { code: "EVENT_UNKNOWN", stepKey: null, about: "gone.event" },
  ]);
});

const FORM = {
  kind: "on_form",
  about: "person_starting",
  fields: [{ key: "late", label: "Late", kind: "choice", required: true, options: ["Yes", "No"] }],
};
const CHOICE = {
  kind: "choice",
  display: "buttons",
  options: [
    { code: "approved", label: "Approve", commentRequired: false },
    { code: "rejected", label: "Reject", commentRequired: true },
  ],
};
const DECISION = { ...STEP, task: { ...STEP.task, resultForm: CHOICE } };

it.each([
  {
    problem: { code: "CONDITION_FIELD_UNKNOWN", stepKey: "prepare", about: "gone" },
    change: { steps: [{ ...STEP, onlyWhen: [{ field: "gone", in: ["Yes"] }] }] },
  },
  {
    problem: { code: "CONDITION_VALUE_NOT_OFFERED", stepKey: "prepare", about: "Maybe" },
    change: { steps: [{ ...STEP, onlyWhen: [{ field: "late", in: ["Maybe"] }] }] },
  },
  {
    problem: { code: "FORM_FIELD_KEY_USED_TWICE", stepKey: null, about: "late" },
    change: { trigger: { ...FORM, fields: [...FORM.fields, ...FORM.fields] } },
  },
  {
    problem: { code: "DATE_FIELD_UNKNOWN", stepKey: null, about: "lastDay" },
    change: {
      steps: [{ ...STEP, startOn: { ...STEP.task.due, from: { recordDate: "lastDay" } } }],
    },
  },
  {
    problem: { code: "OFFSET_TOO_LONG", stepKey: "prepare", about: "366" },
    change: { steps: [{ ...STEP, startOn: { amount: 400, unit: "calendar_days" } }] },
  },
  {
    problem: { code: "APPROVAL_STEP_CANNOT_APPROVE", stepKey: "prepare", about: "prepare" },
    change: { approval: { steps: ["prepare"], needed: "all", approvedBy: "approved" } },
  },
  {
    problem: { code: "APPROVAL_NEEDS_TOO_MANY", stepKey: null, about: "2" },
    change: {
      steps: [DECISION],
      approval: { steps: ["prepare"], needed: 2, approvedBy: "approved" },
    },
  },
  {
    problem: { code: "STEP_WAITS_FOR_UNKNOWN_STEP", stepKey: "prepare", about: "$approval" },
    change: { steps: [{ ...STEP, after: ["$approval"] }] },
  },
  {
    problem: { code: "RESULT_NOT_OFFERED", stepKey: "order", about: "$approval" },
    change: {
      steps: [
        DECISION,
        { ...STEP, key: "order", after: [{ step: "$approval", when: { result: "yes" } }] },
      ],
      approval: { steps: ["prepare"], needed: "all", approvedBy: "approved" },
    },
  },
  {
    problem: { code: "STEPS_WAIT_FOR_EACH_OTHER", stepKey: "prepare", about: "prepare" },
    change: {
      steps: [{ ...DECISION, after: ["$approval"] }],
      approval: { steps: ["prepare"], needed: "all", approvedBy: "approved" },
    },
  },
  {
    problem: { code: "STEP_REPEATED_BY_EARLIER_STEP", stepKey: "test", about: "prepare" },
    change: {
      steps: [STEP, { ...STEP, key: "test", after: [{ step: "prepare", again: true }] }],
    },
  },
])("finds $problem.code", ({ problem, change }) => {
  expect(checkDraft({ ...DRAFT, trigger: FORM, ...change }, CATALOG).problems).toEqual([problem]);
});

it("names a value in a task's text that nothing fills in", () => {
  const trigger = { ...FORM, fields: [{ ...FORM.fields[0], key: "app" }] };
  const task = { ...STEP.task, title: "Set up {event.app} for {firstName}", description: "{Ap}" };

  expect(checkDraft({ ...DRAFT, trigger, steps: [{ ...STEP, task }] }, CATALOG).problems).toEqual([
    { code: "TEXT_VALUE_UNKNOWN", stepKey: "prepare", about: "{Ap}" },
  ]);
});
