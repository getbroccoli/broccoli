import { assert } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  calendarDate,
  EXAMPLE_REGISTRATION,
  expect,
  notificationFlow,
  signedIn,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";
import { actionProblem } from "../../processes";

const name = "notifications.notify";
const emailTemplateKey = "example.members";
const recipient = { kind: "record_employees", field: "members" } as const;

test.for([
  { behaviour: "accepts a registered list field", value: recipient, valid: true },
  {
    behaviour: "refuses an unregistered list field",
    value: { ...recipient, field: "unknown" },
    valid: false,
  },
  {
    behaviour: "refuses a single person field as a list",
    value: { ...recipient, field: "owner" },
    valid: false,
  },
  {
    behaviour: "refuses a list field as a single person",
    value: { ...recipient, kind: "record_employee" },
    valid: false,
  },
  {
    behaviour: "refuses extra employee ids on the recipient",
    value: { kind: "record_employee", field: "owner", employeeIds: ["bo"] },
    valid: false,
  },
])("$behaviour", ({ value, valid }, { orm }) => {
  const { notifications } = listFlow(orm, []);
  const params = { recipient: value, emailTemplateKey };
  const step = { kind: "action", key: "step", action: { name, params } } as const;
  const action = notifications.actions[name]!;
  expect(action.params.safeParse(params).success).toBe(valid);
  expect(actionProblem(step, [step], notifications.actions) === null).toBe(valid);
});

test("emails each member except the person who triggered the run and reuses their job keys", async ({
  orm,
  seed,
}) => {
  await seed.mailSettings();
  const bo = await joinedEmployee(seed, "bo");
  const cy = await joinedEmployee(seed, "cy");
  const flow = listFlow(orm, ["ann", bo.id, cy.id]);
  const keys = [`run:step:${bo.id}`, `run:step:${cy.id}`].sort();

  await flow.notify({ byEmployeeId: "ann" });
  expect(flow.keys()).toEqual(keys);
  await flow.deliver();
  expect(flow.mail.messages.map((message) => message.to).sort()).toEqual(
    [bo.email, cy.email].sort(),
  );

  await flow.notify({ byEmployeeId: "ann" });
  expect(flow.keys()).toEqual(keys);
});

test("queues one job for a person listed twice", async ({ orm }) => {
  const flow = listFlow(orm, ["bo", "bo"]);
  await flow.notify();
  expect(flow.keys()).toEqual(["run:step:bo"]);
});

test("excludes the step author when there is no trigger event", async ({ orm }) => {
  const flow = listFlow(orm, ["ann", "bo"]);
  await flow.notify({ author: signedIn(orm, { employeeId: "ann", profiles: ["EMPLOYEE"] }) });
  expect(flow.keys()).toEqual(["run:step:bo"]);
});

test("emails only the member who can see the record", async ({ orm, seed }) => {
  await seed.mailSettings();
  const bo = await joinedEmployee(seed, "bo");
  const cy = await joinedEmployee(seed, "cy");
  const flow = listFlow(orm, [bo.id, cy.id], cy.id);

  await flow.notify();
  await flow.deliver();

  expect(flow.mail.messages.map((message) => message.to)).toEqual([bo.email]);
});

test("queues no job for an empty list", async ({ orm }) => {
  const flow = listFlow(orm, []);
  await flow.notify();
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses 201 recipients before queuing any job", async ({ orm }) => {
  const flow = listFlow(
    orm,
    Array.from({ length: 201 }, (_, index) => String(index)),
  );
  await expect(flow.notify()).rejects.toMatchObject({ name: "ApplicationError", code: "CONFLICT" });
  expect(flow.queuedJobs).toEqual([]);
});

test("queues 200 jobs when the list also contains the author", async ({ orm }) => {
  const members = Array.from({ length: 200 }, (_, index) => String(index));
  const flow = listFlow(orm, [...members, "ann"]);
  await flow.notify({ author: signedIn(orm, { employeeId: "ann", profiles: ["EMPLOYEE"] }) });
  expect(flow.keys()).toEqual(members.map((id) => `run:step:${id}`).sort());
});

async function joinedEmployee(seed: TestSeed, name: string) {
  const user = await seed.user({ email: `${name}.personal@example.com` });
  return seed.employee({ email: `${name}@example.com`, userId: user.id });
}

function listFlow(orm: Orm, members: readonly string[], hiddenFrom?: string) {
  const flow = notificationFlow(orm, {
    today: () => calendarDate("2026-11-12"),
    recordTypes: {
      example: {
        ...EXAMPLE_REGISTRATION,
        processes: {
          readSubjects: () => Promise.resolve(new Map([["record", null]])),
          employeeFields: ["owner"],
          readEmployees: () => Promise.resolve({ owner: "ann" }),
          employeeListFields: ["members"],
          readEmployeeLists: () => Promise.resolve({ members }),
        },
      },
    },
    emailTemplates: {
      [emailTemplateKey]: {
        template: {
          name: "members",
          render: () => ({ subject: "Record updated", blocks: [], footer: "" }),
        },
        readValues: (_id, employeeId) =>
          Promise.resolve(employeeId === hiddenFrom ? null : { values: {}, senderName: null }),
      },
    },
  });
  return {
    ...flow,
    keys: () =>
      flow.queuedJobs
        .map((job) => {
          assert(job.name === "notifications.send");
          return job.payload.key;
        })
        .sort(),
    notify({
      byEmployeeId,
      author = SYSTEM,
    }: { byEmployeeId?: string; author?: SecurityContext } = {}) {
      return flow.transact((tx) =>
        flow.notifications.actions[name]!.run(SYSTEM, tx, {
          run: {
            id: "run",
            recordType: "example",
            recordId: "record",
            subjectEmployeeId: null,
            triggerEvent: byEmployeeId
              ? { id: "event", type: "example.updated", payload: { byEmployeeId } }
              : null,
          },
          step: { key: "step" },
          params: { recipient, emailTemplateKey },
          author,
          cause: { kind: "PROCESS_RUN", ref: "run" },
        }),
      );
    },
  };
}
