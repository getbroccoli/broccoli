import { sql } from "drizzle-orm";
import { type Orm, ormOf } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  authoredDefinition,
  authoredProcesses,
  authoredStep,
  choiceOf,
  expect,
  LAST_WORKING_DAY,
  signedIn,
  standingOf,
  test,
} from "#test/support";

// Processes an admin wrote in the builder, run to the end by the people in them.

const WORKING_DAY_BEFORE_MONDAY = "2027-03-01";

test("the catalog names dates by the words admins know", ({ orm }) => {
  const catalog = authoredProcesses(orm, "2027-02-26").processes.builder.readCatalog(ADMIN);

  const employees = catalog.recordTypes.find(({ type }) => type === "employee");
  expect(employees?.label).toBe("People");
  expect(employees?.dateFields).toContainEqual({
    name: "startDate",
    label: "Start date",
    options: null,
  });
});

test("onboarding prepares in parallel, then repeats the access check until it passes", async ({
  orm,
  seed,
}) => {
  const { it, hr, manager, starter } = await people(seed, { startDate: "2027-03-08" });
  const authored = authoredProcesses(orm, "2027-02-26");
  const key = await authored.publish("Onboarding", onboarding({ it, hr }));

  expect(await authored.dayComes(WORKING_DAY_BEFORE_MONDAY)).toMatchObject({ runsStarted: 1 });

  const [run] = await authored.processes.listRuns(ADMIN, key);
  const started = await authored.read(run!.id);
  expect(standingOf(started)).toEqual({
    equipment: "2027-03-05",
    documents: "2027-03-05",
    intro: "2027-03-08",
    check: "step_waiting_to_start",
    repair: "step_waiting_to_start",
  });
  expect(started.steps.slice(0, 3).map(({ task }) => task?.assigneeEmployeeId)).toEqual([
    it,
    hr,
    manager,
  ]);

  // IT is ready early, so the check still waits for day one.
  expect(standingOf(await authored.finish(run!.id, "equipment"))).toMatchObject({
    check: "step_waiting_to_start",
  });
  await authored.dayComes("2027-03-08");
  const dayOne = await authored.read(run!.id);
  expect(standingOf(dayOne)).toMatchObject({ check: "2027-03-08" });
  expect(dayOne.steps[3]!.task?.assigneeEmployeeId).toBe(starter);

  const failed = await authored.finish(run!.id, "check", "failed", "No email yet");
  expect(standingOf(failed)).toMatchObject({ repair: "2027-03-08" });

  // A repair proves nothing by itself: the employee checks again.
  expect(standingOf(await authored.finish(run!.id, "repair"))).toMatchObject({
    check: "2027-03-08",
  });
  await authored.finish(run!.id, "documents");
  await authored.finish(run!.id, "intro");
  expect((await authored.finish(run!.id, "check", "works")).run.status).toBe("finished");
});

test("offboarding moves open deadlines to the changed last day once confirmed", async ({
  orm,
  seed,
}) => {
  const { it, office, leaver } = await offboardingPeople(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  await authored.setLastWorkingDay(leaver, "2027-03-12");
  const key = await authored.publish("Offboarding", offboarding({ it, office }));
  await authored.dayComes("2027-03-05");
  const [run] = await authored.processes.listRuns(ADMIN, key);
  const runId = run!.id;
  expect(standingOf(await authored.read(runId))).toEqual({
    handover: "2027-03-11",
    return: "2027-03-12",
    disable: "step_waiting_to_start",
  });
  await authored.finish(runId, "handover");
  await authored.setLastWorkingDay(leaver, "2027-03-19");

  const changes = await authored.processes.readDeadlineChanges(ADMIN, runId);

  expect(changes).toMatchObject([{ stepKey: "return", from: "2027-03-12", to: "2027-03-19" }]);
  expect(standingOf(await authored.read(runId))).toMatchObject({ return: "2027-03-12" });
  await expect(
    authored.processes.changeDeadlines(ADMIN, runId, [
      { taskId: changes[0]!.taskId, to: "2027-03-18" },
    ]),
  ).rejects.toMatchObject({ code: "CONFLICT" });

  await authored.processes.changeDeadlines(ADMIN, runId, changes);

  const moved = await authored.read(runId);
  expect(standingOf(moved)).toMatchObject({ return: "2027-03-19" });
  expect(moved.steps[0]).toMatchObject({
    status: "step_completed",
    task: { dueDate: "2027-03-11" },
  });
  // Access goes on the new last day, whatever is still out.
  await authored.dayComes("2027-03-12");
  expect(standingOf(await authored.read(runId))).toMatchObject({
    disable: "step_waiting_to_start",
  });
  await authored.dayComes("2027-03-19");
  expect(standingOf(await authored.read(runId))).toMatchObject({ disable: "2027-03-19" });
});

test("reminds once of an overdue return, which stays open with its owner", async ({
  orm,
  seed,
}) => {
  const { it, office, leaver } = await offboardingPeople(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  await authored.setLastWorkingDay(leaver, "2027-03-12");
  const key = await authored.publish("Offboarding", offboarding({ it, office }));
  await authored.dayComes("2027-03-05");
  const [run] = await authored.processes.listRuns(ADMIN, key);

  await authored.dayComes("2027-03-12");
  expect(authored.reminded).toEqual([]);
  await authored.dayComes("2027-03-13");
  await authored.dayComes("2027-03-14");

  const { steps } = await authored.read(run!.id);
  expect(authored.reminded).toEqual([{ taskId: steps[1]!.task!.id }]);
  expect(steps[1]!.task).toMatchObject({ status: "to_do", assigneeEmployeeId: office });
});

test("a task given after its due date is reminded of the day after, not at once", async ({
  orm,
  seed,
}) => {
  const { it, office, leaver } = await offboardingPeople(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  await authored.setLastWorkingDay(leaver, "2027-03-12");
  await authored.publish("Offboarding", offboarding({ it, office, startsDaysBefore: 0 }));

  await authored.dayComes("2027-03-15");
  expect(authored.reminded).toEqual([]);

  await authored.dayComes("2027-03-16");
  expect(authored.reminded).toHaveLength(1);
});

test("an access request is approved, then fulfilled, then verified", async ({ orm, seed }) => {
  const { it, manager, starter } = await people(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  const key = await authored.publish("Access request", accessRequest({ it }));
  const { runId } = await authored.processes.forms.sendForm(
    signedIn(orm, { employeeId: starter, profiles: ["EMPLOYEE"] }),
    { processKey: key, employeeId: null, answers: ACCESS_ANSWERS },
  );

  const asked = await authored.read(runId);
  expect(asked.steps[0]).toMatchObject({
    title: "Give Editor in Design tool?",
    task: { assigneeEmployeeId: manager },
  });
  expect(standingOf(await authored.finish(runId, "decide", "approved"))).toMatchObject({
    decide: "step_completed",
    fulfil: "2027-03-01",
    verify: "step_waiting_to_start",
  });
  const fulfilled = await authored.finish(runId, "fulfil");
  expect(fulfilled.run.status).toBe("in_progress");
  expect(fulfilled.steps[2]!.task?.assigneeEmployeeId).toBe(starter);
  expect((await authored.finish(runId, "verify", "works")).run.status).toBe("finished");
});

test("a refused access request asks nobody for more work", async ({ orm, seed }) => {
  const { it, starter } = await people(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  const key = await authored.publish("Access request", accessRequest({ it }));
  const { runId } = await sendAs(authored, orm, starter, key, ACCESS_ANSWERS);

  const refused = await authored.finish(runId, "decide", "rejected", "Not this quarter");

  expect(refused.run.status).toBe("finished");
  expect(standingOf(refused)).toEqual({
    decide: "step_completed",
    fulfil: "step_not_reached",
    verify: "step_not_reached",
  });
});

test("names each form answer it refuses and starts nothing", async ({ orm, seed }) => {
  const { it, starter } = await people(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  const key = await authored.publish("Access request", accessRequest({ it }));

  await expect(
    sendAs(authored, orm, starter, key, { ...ACCESS_ANSWERS, app: " ", until: "soon" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [
      { field: "app", code: "required" },
      { field: "until", code: "invalid" },
    ],
  });
  expect(await authored.processes.listRuns(ADMIN, key)).toEqual([]);
});

test.for([
  { late: "Yes", afterManager: "2027-03-01", status: "in_progress" },
  { late: "No", afterManager: "step_skipped", status: "finished" },
])(
  "HR decides a leave exception after the manager when late is $late",
  async ({ late, afterManager, status }, { orm, seed }) => {
    const { hr, starter } = await people(seed);
    const authored = authoredProcesses(orm, "2027-03-01");
    const key = await authored.publish("Leave exception", leaveException({ hr }));
    const { runId } = await sendAs(authored, orm, starter, key, { late });

    const decided = await authored.finish(runId, "manager", "approved");

    expect(standingOf(decided)).toMatchObject({ hr: afterManager });
    expect(decided.run.status).toBe(status);
  },
);

test("two of three approvals decide training: one no leaves it open", async ({ orm, seed }) => {
  const { it, hr, office, starter } = await people(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  const key = await authored.publish("Training", training({ it, hr, office }));
  const { runId } = await sendAs(authored, orm, starter, key, {});

  await authored.finish(runId, "it", "approved");
  const split = await authored.finish(runId, "hr", "rejected");
  expect(split.run.status).toBe("in_progress");
  expect(standingOf(split)).toMatchObject({ office: "2027-03-01" });
  const approved = await authored.finish(runId, "office", "approved");
  expect(standingOf(approved)).toMatchObject({ order: "2027-03-01" });
  expect((await authored.finish(runId, "order")).run.status).toBe("finished");
});

test("two noes of three close the third decision and order nothing", async ({ orm, seed }) => {
  const { it, hr, office, starter } = await people(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  const key = await authored.publish("Training", training({ it, hr, office }));
  const { runId } = await sendAs(authored, orm, starter, key, {});

  await authored.finish(runId, "it", "rejected");
  const decided = await authored.finish(runId, "hr", "rejected");

  expect(decided.run.status).toBe("finished");
  expect(decided.steps[2]).toMatchObject({
    status: "step_skipped",
    skipReason: "approval_already_decided",
    task: { status: "cancelled" },
  });
  expect(decided.steps[3]).toMatchObject({ key: "order", status: "step_not_reached" });
});

test("a job change goes ahead only once HR and the department head both agree", async ({
  orm,
  seed,
}) => {
  const { it, hr, office, starter } = await people(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  const key = await authored.publish("Job change", jobChange({ hr, head: office, it }));
  const { runId } = await sendAs(authored, orm, starter, key, {});

  expect(standingOf(await authored.finish(runId, "hr", "approved"))).toMatchObject({
    head: "2027-03-01",
    apply: "step_waiting_to_start",
  });
  expect(standingOf(await authored.finish(runId, "head", "approved"))).toMatchObject({
    apply: "2027-03-01",
  });
});

test("asking one person again after a rejection asks the one it closed again too", async ({
  orm,
  seed,
}) => {
  const { it, hr, office, starter } = await people(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  const key = await authored.publish("Job change", reworkedJobChange({ hr, head: office, it }));
  const { runId } = await sendAs(authored, orm, starter, key, {});

  await authored.finish(runId, "hr", "rejected");
  await authored.finish(runId, "rework");
  const askedAgain = await authored.finish(runId, "hr", "approved");

  expect(standingOf(askedAgain)).toMatchObject({
    head: "2027-03-01",
    apply: "step_waiting_to_start",
  });
  expect(standingOf(await authored.finish(runId, "head", "approved"))).toMatchObject({
    apply: "2027-03-01",
  });
});

test("a run in progress stays on the version it started with", async ({ orm, seed }) => {
  const { it, hr, starter } = await people(seed);
  const { starter: nextStarter } = await people(seed);
  const authored = authoredProcesses(orm, "2027-03-01");
  const key = await authored.publish("Access request", accessRequest({ it }));
  const { runId } = await sendAs(authored, orm, starter, key, ACCESS_ANSWERS);
  const { builder } = authored.processes;

  await builder.saveDraft(ADMIN, {
    processKey: key,
    name: "Access request",
    description: "",
    definition: accessRequest({ it: hr }),
  });
  await builder.publishDraft(ADMIN, key);

  const { runId: laterRunId } = await sendAs(authored, orm, nextStarter, key, ACCESS_ANSWERS);
  const holderOf = async (id: string) =>
    (await authored.finish(id, "decide", "approved")).steps[1]!.task?.assigneeEmployeeId;
  expect([await holderOf(runId), await holderOf(laterRunId)]).toEqual([it, hr]);
});

test("a preview shows who would act and stores nothing", async ({ orm, seed }) => {
  const { it } = await people(seed);
  const { processes } = authoredProcesses(orm, "2027-03-01");
  const stored = async () =>
    (
      await ormOf(orm).execute(sql`
        select (select count(*) from process_runs) as runs,
               (select count(*) from tasks) as tasks,
               (select count(*) from processes) as processes,
               (select count(*) from process_versions) as versions,
               (select count(*) from record_history) as history`)
    ).rows;
  const before = await stored();

  const { preview } = await processes.builder.preview(ADMIN, {
    definition: accessRequest({ it }),
    day: "2027-03-01",
    subjectFirstName: "Alex",
    managerId: "sample:manager",
    recordDates: {},
    values: ACCESS_ANSWERS,
    answers: { decide: ["approved"] },
  });

  expect(preview?.tasks.map(({ assignee }) => assignee.employeeId)).toEqual([
    "sample:manager",
    it,
    "sample:subject",
  ]);
  expect(await stored()).toEqual(before);
});

type Authored = ReturnType<typeof authoredProcesses>;
type Seed = {
  employee(values?: { startDate?: string }): Promise<{ id: string }>;
  manager(employeeId: string, managerId: string): Promise<unknown>;
};

async function people(seed: Seed, { startDate = "2020-01-06" } = {}) {
  const [it, hr, office, manager] = await Promise.all(
    Array.from({ length: 4 }, () => seed.employee({ startDate: "2020-01-06" })),
  );
  const starter = await seed.employee({ startDate });
  await seed.manager(starter.id, manager!.id);
  return {
    it: it!.id,
    hr: hr!.id,
    office: office!.id,
    manager: manager!.id,
    starter: starter.id,
  };
}

async function offboardingPeople(seed: Seed) {
  const { it, office, starter } = await people(seed);
  return { it, office, leaver: starter };
}

function sendAs(
  authored: Authored,
  orm: Orm,
  employeeId: string,
  processKey: string,
  answers: Record<string, string>,
) {
  const ctx = signedIn(orm, { employeeId, profiles: ["EMPLOYEE"] });
  return authored.processes.forms.sendForm(ctx, { processKey, employeeId: null, answers });
}

const ACCESS_ANSWERS = {
  app: "Design tool",
  role: "Editor",
  reason: "Joining the brand project",
  until: "2027-06-30",
};

const role = (key: string, employeeId: string) => ({ key, name: key.toUpperCase(), employeeId });
const heldBy = (key: string) => ({ kind: "process_role" as const, role: key });
const FROM_STEP_START = {
  amount: 0,
  unit: "calendar_days" as const,
  from: "step_start" as const,
};
const DECISION = choiceOf("approved", "rejected");

function onboarding({ it, hr }: { it: string; hr: string }) {
  const beforeStart = { recordDate: "startDate" };
  return authoredDefinition({
    trigger: {
      kind: "on_record_date",
      recordType: "employee",
      dateField: "startDate",
      offset: { amount: -5, unit: "business_days" },
      maxDaysLate: 7,
    },
    roles: [role("it", it), role("hr", hr)],
    steps: [
      authoredStep("equipment", {
        assignee: heldBy("it"),
        due: { amount: -1, unit: "business_days", from: beforeStart },
      }),
      authoredStep("documents", {
        assignee: heldBy("hr"),
        due: { amount: -1, unit: "business_days", from: beforeStart },
      }),
      authoredStep("intro", { due: { amount: 0, unit: "calendar_days", from: beforeStart } }),
      authoredStep("check", {
        assignee: { kind: "subject" },
        due: FROM_STEP_START,
        resultForm: choiceOf("works", "failed!"),
        step: {
          after: ["equipment", { step: "repair", when: null, again: true }],
          startOn: { amount: 0, unit: "calendar_days", from: beforeStart },
        },
      }),
      authoredStep("repair", {
        assignee: heldBy("it"),
        due: FROM_STEP_START,
        step: { after: [{ step: "check", when: { result: "failed" } }] },
      }),
    ],
  });
}

function offboarding({
  it,
  office,
  startsDaysBefore = 5,
}: {
  it: string;
  office: string;
  startsDaysBefore?: number;
}) {
  const lastDay = { recordDate: LAST_WORKING_DAY };
  return authoredDefinition({
    trigger: {
      kind: "on_record_date",
      recordType: "employee",
      dateField: LAST_WORKING_DAY,
      offset: { amount: -startsDaysBefore, unit: "business_days" },
      maxDaysLate: 7,
    },
    roles: [role("it", it), role("office", office)],
    steps: [
      authoredStep("handover", { due: { amount: -1, unit: "business_days", from: lastDay } }),
      authoredStep("return", {
        assignee: heldBy("office"),
        due: { amount: 0, unit: "calendar_days", from: lastDay },
        remindWhenOverdue: true,
      }),
      authoredStep("disable", {
        assignee: heldBy("it"),
        due: { amount: 0, unit: "calendar_days", from: lastDay },
        step: { startOn: { amount: 0, unit: "calendar_days", from: lastDay } },
      }),
    ],
  });
}

function accessRequest({ it }: { it: string }) {
  const text = (key: string) => ({ key, label: key, kind: "text" as const, required: true });
  return authoredDefinition({
    trigger: {
      kind: "on_form",
      about: "person_starting",
      fields: [
        text("app"),
        text("role"),
        text("reason"),
        { key: "until", label: "Needed until", kind: "date", required: true },
      ],
    },
    roles: [role("it", it)],
    steps: [
      authoredStep("decide", {
        title: "Give {event.role} in {event.app}?",
        resultForm: choiceOf("approved", "rejected!"),
      }),
      authoredStep("fulfil", {
        assignee: heldBy("it"),
        step: { after: [{ step: "decide", when: { result: "approved" } }] },
      }),
      authoredStep("verify", {
        assignee: { kind: "subject" },
        resultForm: choiceOf("works", "failed!"),
        step: { after: ["fulfil"] },
      }),
    ],
  });
}

function leaveException({ hr }: { hr: string }) {
  return authoredDefinition({
    trigger: {
      kind: "on_form",
      about: "person_starting",
      fields: [
        { key: "late", label: "Late?", kind: "choice", required: true, options: ["Yes", "No"] },
      ],
    },
    roles: [role("hr", hr)],
    steps: [
      authoredStep("manager", { resultForm: DECISION }),
      authoredStep("hr", {
        assignee: heldBy("hr"),
        resultForm: DECISION,
        step: {
          after: [{ step: "manager", when: { result: "approved" } }],
          onlyWhen: [{ field: "late", in: ["Yes"] }],
        },
      }),
    ],
  });
}

function training(holders: { it: string; hr: string; office: string }) {
  const keys = ["it", "hr", "office"] as const;
  return authoredDefinition({
    trigger: { kind: "on_form", about: "person_starting", fields: [] },
    roles: keys.map((key) => role(key, holders[key])),
    steps: [
      ...keys.map((key) =>
        authoredStep(key, { assignee: heldBy(key), resultForm: choiceOf("approved", "rejected") }),
      ),
      authoredStep("order", {
        assignee: heldBy("office"),
        step: { after: [{ step: "$approval", when: { result: "approved" } }] },
      }),
    ],
    approval: { steps: [...keys], needed: 2, approvedBy: "approved" },
  });
}

function jobChange({ hr, head, it }: { hr: string; head: string; it: string }) {
  return authoredDefinition({
    trigger: { kind: "on_form", about: "person_starting", fields: [] },
    roles: [role("hr", hr), role("head", head), role("it", it)],
    steps: [
      authoredStep("hr", { assignee: heldBy("hr"), resultForm: DECISION }),
      authoredStep("head", { assignee: heldBy("head"), resultForm: DECISION }),
      authoredStep("apply", {
        assignee: heldBy("it"),
        step: {
          after: ["hr", "head"].map((step) => ({ step, when: { result: "approved" } })),
        },
      }),
    ],
    approval: { steps: ["hr", "head"], needed: "all", approvedBy: "approved" },
  });
}

/** The job change with its rejection reworked, after which only HR is named to decide again. */
function reworkedJobChange(holders: { hr: string; head: string; it: string }) {
  const definition = jobChange(holders);
  const rework = authoredStep("rework", {
    step: { after: [{ step: "$approval", when: { result: "rejected" } }] },
  });
  const [hr, head, apply] = definition.steps;
  const again = { step: "rework", when: null, again: true as const };
  const approved = { step: "$approval", when: { result: "approved" } };
  return {
    ...definition,
    steps: [{ ...hr!, after: [again] }, head!, { ...apply!, after: [approved] }, rework],
  };
}
