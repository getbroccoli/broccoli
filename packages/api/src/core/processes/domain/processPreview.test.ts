import type { CalendarDate } from "@getbroccoli/sdk/dates";
import { describe, expect, it } from "vitest";

import { definitionSchema } from "./definitionSchema";
import type { ProcessDefinition, StoredProcessDefinition } from "./processDefinition";
import { type PreviewScenario, previewProcess } from "./processPreview";

const MONDAY = "2027-03-01" as CalendarDate;

describe("previewProcess", () => {
  it("counts the start and due days in working days from the record's date", () => {
    const preview = previewProcess(
      definition({
        trigger: onRecordDate("startDate", { amount: -5, unit: "business_days" }),
        steps: [task("equipment"), task("access", { due: { ...DAY_ZERO, ...FROM_START_DATE } })],
      }),
      scenario({ recordDates: { startDate: "2027-03-15" as CalendarDate } }),
    );

    expect(preview.startDay).toBe("2027-03-08");
    expect(preview.tasks).toMatchObject([
      { stepKey: "equipment", startsOn: "2027-03-08", dueOn: "2027-03-08" },
      { stepKey: "access", startsOn: "2027-03-08", dueOn: "2027-03-15" },
    ]);
  });

  it("starts a step on its own day though the step before it is done earlier", () => {
    const preview = previewProcess(
      definition({
        steps: [
          task("prepare"),
          { ...task("test", { after: ["prepare"] }), startOn: { ...DAY_ZERO, ...FROM_START_DATE } },
        ],
      }),
      scenario({ recordDates: { startDate: "2027-03-10" as CalendarDate } }),
    );

    expect(preview.tasks[1]).toMatchObject({
      startsOn: "2027-03-10",
      startedBy: [{ stepKey: "prepare", result: null }],
    });
  });

  it("gives a failed check a repair, then the check again", () => {
    const preview = previewProcess(
      checkAndRepair,
      scenario({ answers: { check: ["failed", "works"] } }),
    );

    expect(preview.tasks).toMatchObject([
      { stepKey: "check", attempt: 1, answer: "failed", startedBy: [] },
      { stepKey: "repair", startedBy: [{ stepKey: "check", result: "failed" }] },
      { stepKey: "check", attempt: 2, answer: "works", startedBy: [{ stepKey: "repair" }] },
    ]);
    expect(preview.isFinished).toBe(true);
  });

  it("does not finish when the repair is done but the check is not answered again", () => {
    const preview = previewProcess(checkAndRepair, scenario({ answers: { check: ["failed"] } }));

    expect(preview.tasks.at(-1)).toMatchObject({ stepKey: "check", attempt: 2, doneOn: null });
    expect(preview.isFinished).toBe(false);
  });

  it("stops a check that never passes", () => {
    const failures = Array.from({ length: 1000 }, () => "failed");

    const preview = previewProcess(checkAndRepair, scenario({ answers: { check: failures } }));

    expect(preview.isFinished).toBe(false);
  });

  it("starts nothing for an event that does not match", () => {
    const onStatus = definition({
      trigger: {
        kind: "on_event",
        event: "shift.changed",
        when: { field: "status", in: ["needs_replacement"] },
        run: "after_commit",
      },
      steps: [task("replace")],
    });

    expect(previewProcess(onStatus, scenario({ values: { status: "planned" } }))).toMatchObject({
      isStarted: false,
      tasks: [],
      isFinished: false,
    });
    expect(
      previewProcess(onStatus, scenario({ values: { status: "needs_replacement" } })).tasks,
    ).toHaveLength(1);
  });

  it("skips a step whose condition does not hold", () => {
    const preview = previewProcess(
      definition({
        steps: [task("manager"), { ...task("hr"), onlyWhen: [{ field: "late", in: ["Yes"] }] }],
      }),
      scenario({ values: { late: "No" } }),
    );

    expect(preview.tasks.map(({ stepKey }) => stepKey)).toEqual(["manager"]);
    expect(preview.steps[1]).toMatchObject({
      status: "step_skipped",
      skipReason: "condition_not_met",
    });
  });

  it("reminds of a task left open the day after it was due", () => {
    const preview = previewProcess(
      definition({ steps: [task("return", { remindWhenOverdue: true })] }),
      scenario({ answers: { return: [null] } }),
    );

    expect(preview.tasks).toMatchObject([{ doneOn: null, remindedOn: "2027-03-02" }]);
  });

  it.each([
    { answers: ["no"], status: "pending", open: 2 },
    { answers: ["no", "no"], status: "rejected", open: 0 },
    { answers: ["yes", "no", "yes"], status: "approved", open: 0 },
  ])("is $status when two of three must approve after $answers", ({ answers, status, open }) => {
    const [first, second, third] = answers;

    const preview = previewProcess(
      twoOfThree,
      scenario({ answers: { first: [first!], second: [second ?? null], third: [third ?? null] } }),
    );

    expect(preview.approval).toMatchObject({ status, open, needed: 2 });
  });

  it.each([
    { outcome: "approved", answers: ["yes", "yes"], started: ["order"], other: "tell" },
    { outcome: "rejected", answers: ["no", "no"], started: ["tell"], other: "order" },
  ])("goes on with what follows an approval once $outcome", ({ answers, started, other }) => {
    const [first, second] = answers;

    const preview = previewProcess(
      orderOnceApproved,
      scenario({ answers: { first: [first!], second: [second!], third: [null] } }),
    );

    expect(preview.tasks.slice(3).map(({ stepKey }) => stepKey)).toEqual(started);
    expect(preview.steps.find(({ stepKey }) => stepKey === other)?.status).toBe("step_not_reached");
  });

  it("says which outcome of the approval a step still waits for", () => {
    const preview = previewProcess(
      orderOnceApproved,
      scenario({ answers: { first: ["yes"], second: [null], third: [null] } }),
    );

    expect(preview.steps.find(({ stepKey }) => stepKey === "order")).toMatchObject({
      status: "step_waiting_to_start",
      waitsFor: [{ stepKey: "$approval", result: "approved" }],
    });
  });

  it("starts nothing after an approval that no decider was ever asked for", () => {
    const preview = previewProcess(
      definition({
        steps: [
          task("screen", { resultForm: choice("yes", "no") }),
          task("decide", {
            after: [{ step: "screen", when: { result: "yes" } }],
            resultForm: choice("yes", "no"),
          }),
          task("tell", { after: [{ step: "$approval", when: { result: "rejected" } }] }),
        ],
        approval: { steps: ["decide"], needed: "all", approvedBy: "yes" },
      }),
      scenario({ answers: { screen: ["no"] } }),
    );

    expect(preview.steps[2]).toMatchObject({ stepKey: "tell", status: "step_not_reached" });
  });

  it("closes the other decisions once a missing decider makes approval impossible", () => {
    const preview = previewProcess(
      definition({
        steps: [
          task("owner", {
            assignee: { kind: "workspace_owner" },
            resultForm: choice("yes", "no"),
          }),
          task("manager", { resultForm: choice("yes", "no") }),
        ],
        approval: { steps: ["owner", "manager"], needed: "all", approvedBy: "yes" },
      }),
      scenario({ candidates: { ...CANDIDATES, subjects_manager: null } }),
    );

    expect(preview).toMatchObject({ isFinished: true, tasks: [] });
  });

  it.each([
    { needed: "all" as const, waitsFor: "$approval", result: "rejected" },
    { needed: "all" as const, waitsFor: "first", result: "no" },
    { needed: 2, waitsFor: "$approval", result: "rejected" },
  ])(
    "asks everyone who has not approved again when $waitsFor sends the first back ($needed)",
    ({ needed, waitsFor, result }) => {
      const preview = previewProcess(
        fixAndAskFirstAgain({ needed, waitsFor, result }),
        scenario({ answers: { first: ["no", "yes"], second: ["no", null] } }),
      );

      expect(preview.approval).toMatchObject({ status: "pending", approved: 1, open: 1 });
      expect(preview.steps.find(({ stepKey }) => stepKey === "second")?.status).toBe(
        "step_awaiting_task_completion",
      );
    },
  );

  it("approves when no decision was needed", () => {
    const small = [{ field: "size", in: ["big"] }];
    const preview = previewProcess(
      definition({
        ...orderOnceApproved,
        steps: orderOnceApproved.steps.map((step) =>
          twoOfThree.approval!.steps.includes(step.key) ? { ...step, onlyWhen: small } : step,
        ),
      }),
      scenario({ values: { size: "small" } }),
    );

    expect(preview.approval).toMatchObject({ status: "approved", needed: 0 });
    expect(preview.tasks.map(({ stepKey }) => stepKey)).toEqual(["order"]);
  });

  it("warns that one person would decide twice", () => {
    const preview = previewProcess(
      { ...twoOfThree, approval: { steps: ["first", "second"], needed: "all", approvedBy: "yes" } },
      scenario({}),
    );

    expect(preview.repeatedDeciders).toEqual([
      { employeeId: "sample:manager", stepKeys: ["first", "second"] },
    ]);
  });

  it("names the fallback that found the assignee", () => {
    const preview = previewProcess(
      definition({
        steps: [
          task("intro", {
            assignee: { kind: "subjects_manager", otherwise: { kind: "workspace_owner" } },
          }),
        ],
      }),
      scenario({ candidates: { ...CANDIDATES, subjects_manager: null } }),
    );

    expect(preview.tasks).toMatchObject([
      { assignee: { employeeId: "sample:owner" }, assignedBy: { kind: "workspace_owner" } },
    ]);
  });
});

const DAY_ZERO = { amount: 0, unit: "calendar_days" } as const;
const FROM_START_DATE = { from: { recordDate: "startDate" } };
const CANDIDATES = {
  subject: "sample:subject",
  subjects_manager: "sample:manager",
  workspace_owner: "sample:owner",
};

type StoredStep = StoredProcessDefinition["steps"][number];
type StoredTask = Extract<StoredStep, { kind: "task" }>["task"];

const checkAndRepair = definition({
  steps: [
    task("check", {
      after: [{ step: "repair", when: null, again: true }],
      resultForm: choice("works", "failed"),
    }),
    task("repair", { after: [{ step: "check", when: { result: "failed" } }] }),
  ],
});

const twoOfThree = definition({
  steps: ["first", "second", "third"].map((key) => task(key, { resultForm: choice("yes", "no") })),
  approval: { steps: ["first", "second", "third"], needed: 2, approvedBy: "yes" },
});

const orderOnceApproved = definition({
  ...twoOfThree,
  steps: [
    ...twoOfThree.steps,
    task("order", { after: [{ step: "$approval", when: { result: "approved" } }] }),
    task("tell", { after: [{ step: "$approval", when: { result: "rejected" } }] }),
  ],
});

function fixAndAskFirstAgain(given: {
  needed: "all" | number;
  waitsFor: string;
  result: string;
}): ProcessDefinition {
  const decision = { resultForm: choice("yes", "no") };
  return definition({
    steps: [
      task("first", { ...decision, after: [{ step: "fix", when: null, again: true }] }),
      task("second", decision),
      task("fix", { after: [{ step: given.waitsFor, when: { result: given.result } }] }),
    ],
    approval: { steps: ["first", "second"], needed: given.needed, approvedBy: "yes" },
  });
}

function definition(
  given: Pick<StoredProcessDefinition, "steps"> & Partial<StoredProcessDefinition>,
): ProcessDefinition {
  return definitionSchema.parse({
    subject: { recordType: "employee" },
    trigger: { kind: "on_form", about: "person_starting", fields: [] },
    outcome: null,
    ...given,
  });
}

function task(
  key: string,
  { after = [], ...given }: Partial<StoredTask> & Pick<StoredStep, "after"> = {},
): StoredStep {
  return {
    key,
    kind: "task",
    after,
    task: {
      assignee: { kind: "subjects_manager" },
      title: key,
      description: null,
      due: DAY_ZERO,
      resultForm: null,
      ...given,
    },
  };
}

function choice(...codes: string[]) {
  return {
    kind: "choice" as const,
    display: "buttons" as const,
    options: codes.map((code) => ({ code, label: code, commentRequired: false })),
  };
}

function onRecordDate(dateField: string, offset: { amount: number; unit: "business_days" }) {
  return {
    kind: "on_record_date" as const,
    recordType: "employee",
    dateField,
    offset,
    maxDaysLate: 7,
  };
}

function scenario(given: Partial<PreviewScenario>): PreviewScenario {
  return {
    day: MONDAY,
    recordDates: {},
    values: {},
    subject: { firstName: "Sam" },
    candidates: CANDIDATES,
    answers: {},
    ...given,
  };
}
