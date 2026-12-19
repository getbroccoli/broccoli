/* eslint-disable max-lines -- Keep the page-action email cases on the shared page flow. */
import type { Orm } from "@getbroccoli/sdk/db";
import type { NotificationEmailTemplate, PageNotice } from "@getbroccoli/sdk/notifications";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import { PERMISSION_PROFILES, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  calendarDate,
  createNotificationPeopleAdapter,
  expect,
  moduleEmailTemplates,
  notificationFlow,
  READABLE_EXAMPLE_REGISTRATION,
  signedIn,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";
import { readableAmong } from "../core/records";
import { moduleScopedNotifications } from "./boundNotifications";

const MODULE_ID = "acme.example";
const TEMPLATE_KEY = "acme.example.assigned";
const MISSING_EMPLOYEE_ID = "00000000-0000-4000-8000-000000000001";

test("refuses a page action email with no signed-in user", async ({ orm }) => {
  const flow = pageFlow(orm);

  await expect(flow.notify(SYSTEM, assignedNotice())).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
    message: "Sign in to do this.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses a signed-out caller before checking whose template it is", async ({ orm }) => {
  const flow = pageFlow(orm);

  await expect(
    flow.notify(SYSTEM, assignedNotice({ emailTemplateKey: "tasks.task_assigned" })),
  ).rejects.toMatchObject({
    code: "UNAUTHENTICATED",
    message: "Sign in to do this.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses an email template another module owns", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(
    flow.notify(ctx, assignedNotice({ emailTemplateKey: "tasks.task_assigned" })),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "This email isn't one this module sends.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses an email template key no module registered", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(
    flow.notify(ctx, assignedNotice({ emailTemplateKey: "acme.example.missing" })),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "This email isn't one this module sends.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses an email template about another record type", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(
    flow.notify(ctx, assignedNotice({ record: { recordType: "other", recordId: "example-1" } })),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "This email isn't one this module sends.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses a notice that names another channel", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);
  const notice = { ...assignedNotice(), channel: "slack" };

  await expect(flow.notify(ctx, notice)).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Email is the only way to tell someone.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses a page action email with an empty key", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(flow.notify(ctx, assignedNotice({ key: "" }))).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Email is the only way to tell someone.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses a page action email with a key over 200 characters", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(flow.notify(ctx, assignedNotice({ key: "x".repeat(201) }))).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Email is the only way to tell someone.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses a page action email with an empty template key", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(flow.notify(ctx, assignedNotice({ emailTemplateKey: "" }))).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Email is the only way to tell someone.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses a page action email with a template key over 200 characters", async ({
  orm,
  seed,
}) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(
    flow.notify(ctx, assignedNotice({ emailTemplateKey: "x".repeat(201) })),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "Email is the only way to tell someone.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses a person field the record type does not register", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(
    flow.notify(ctx, assignedNotice({ recipient: { kind: "record_employee", field: "nope" } })),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    message: "This record has no such person field.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses a record the caller cannot read as not found", async ({ orm, seed }) => {
  const { ctx, employee } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm, { employees: { owner: employee.id } });

  await expect(
    flow.notify(ctx, assignedNotice({ record: { recordType: "example", recordId: "hidden" } })),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such record.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses an employee id that names nobody", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(
    flow.notify(
      ctx,
      assignedNotice({ recipient: { kind: "employee", employeeId: MISSING_EMPLOYEE_ID } }),
    ),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such person.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses an employee id that is empty", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(
    flow.notify(ctx, assignedNotice({ recipient: { kind: "employee", employeeId: "" } })),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such person.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses an employee id that is not a uuid", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const flow = pageFlow(orm);

  await expect(
    flow.notify(
      ctx,
      assignedNotice({ recipient: { kind: "employee", employeeId: "not-a-person" } }),
    ),
  ).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such person.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses emailing a person who has not joined", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const invited = await seed.employee();
  const flow = pageFlow(orm);

  await expect(
    flow.notify(ctx, assignedNotice({ recipient: { kind: "employee", employeeId: invited.id } })),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This person has not joined.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("refuses a person list over 200 people before queuing any job", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const members = Array.from({ length: 201 }, (_, index) => `person-${index}`);
  const flow = pageFlow(orm, { members });

  await expect(
    flow.notify(ctx, assignedNotice({ recipient: { kind: "record_employees", field: "members" } })),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "An email may go to at most 200 people.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

test("queues one email for each joined member of the list", async ({ orm, seed }) => {
  const { ctx } = await signedInCaller(orm, seed);
  const first = await joinedEmployee(seed, "first");
  const second = await joinedEmployee(seed, "second");
  const flow = pageFlow(orm, { members: [first.id, second.id] });
  const notice = assignedNotice({ recipient: { kind: "record_employees", field: "members" } });
  const record = { recordType: "example", recordId: "example-1" };

  const outcome = await flow.notify(ctx, notice);

  expect(outcome).toBe("queued");
  expect(flow.queuedJobs).toEqual([
    {
      name: "notifications.send",
      payload: {
        recipient: { employeeId: first.id },
        emailTemplateKey: notice.emailTemplateKey,
        record,
        key: `${notice.key}:${first.id}`,
      },
    },
    {
      name: "notifications.send",
      payload: {
        recipient: { employeeId: second.id },
        emailTemplateKey: notice.emailTemplateKey,
        record,
        key: `${notice.key}:${second.id}`,
      },
    },
  ]);
});

function assignedNotice(overrides: Partial<PageNotice> = {}): PageNotice {
  return {
    recipient: { kind: "record_employee", field: "owner" },
    emailTemplateKey: TEMPLATE_KEY,
    record: { recordType: "example", recordId: "example-1" },
    key: "acme.example.page:1",
    ...overrides,
  };
}

function pageFlow(
  orm: Orm,
  {
    employees = { owner: null },
    members = [],
  }: { employees?: Record<string, string | null>; members?: readonly string[] } = {},
) {
  const registration: RecordTypeRegistration = {
    ...READABLE_EXAMPLE_REGISTRATION,
    processes: {
      readSubjects: () => Promise.resolve(new Map([["example-1", null]])),
      employeeFields: ["owner"],
      readEmployees: () => Promise.resolve(employees),
      employeeListFields: ["members"],
      readEmployeeLists: () => Promise.resolve({ members }),
    },
  };
  const people = createNotificationPeopleAdapter({ orm, profiles: PERMISSION_PROFILES });
  const flow = notificationFlow(orm, {
    today: () => calendarDate("2026-12-08"),
    recordTypes: { example: registration },
    emailTemplates: moduleEmailTemplates(
      [{ id: MODULE_ID, emailTemplates: { [TEMPLATE_KEY]: emailTemplate() } }],
      {
        readRecipientSecurity: (employeeId) => people.readRecipientSecurity(employeeId),
        isReadable: async (ctx, _recordType, recordId) =>
          (await readableAmong(ctx, registration, [recordId]))(recordId),
      },
    ),
  });
  const scoped = moduleScopedNotifications(MODULE_ID, flow.notifications);
  return {
    ...flow,
    notify: (ctx: SecurityContext, notice: PageNotice) =>
      flow.transact((tx) => scoped.forPageAction(ctx, tx).notify(notice)),
  };
}

function emailTemplate(): NotificationEmailTemplate<object> {
  return {
    recordType: "example",
    readValues: () => Promise.resolve({ values: {}, senderName: null }),
    render: () => ({
      subject: "You are assigned an item",
      blocks: [],
      action: null,
      reason: "you are assigned this item",
    }),
  };
}

async function signedInCaller(orm: Orm, seed: TestSeed) {
  const employee = await seed.employee();
  return {
    employee,
    ctx: signedIn(orm, { employeeId: employee.id, profiles: ["EMPLOYEE"] }),
  };
}

async function joinedEmployee(seed: TestSeed, name: string) {
  const user = await seed.user({ email: `${name}.personal@example.com` });
  return seed.employee({ email: `${name}@example.com`, userId: user.id });
}
