import { vi } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";
import type { NotificationEmailTemplate } from "@getbroccoli/sdk/notifications";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import {
  calendarDate,
  expect,
  notificationFlow,
  READABLE_EXAMPLE_REGISTRATION,
  SYSTEM,
  test,
  type TestSeed,
} from "#test/support";
import { renderEmail } from "../../../integrations/mail";
import { createNotificationPeopleAdapter } from "../../../modules/employees";
import { readableAmong } from "../../records";
import { moduleEmailTemplates } from "./moduleEmailTemplates";

const key = "acme.test.record_changed";
const hostile = "<img src=x onerror=alert(1)>";

test("emails a recipient who may read the record with the module's own template", async ({
  orm,
  seed,
}) => {
  await seed.mailSettings();
  const bo = await joinedEmployee(seed, "bo");
  const template = recordTemplate({ title: "Record changed" });
  const flow = moduleFlow(orm, { ownerId: bo.id, readerId: bo.id, template });

  await flow.notify();
  expect(flow.queuedJobs).toHaveLength(1);
  await flow.deliver();

  expect(flow.mail.messages).toMatchObject([{ to: bo.email, template: { name: key } }]);
  const message = flow.mail.messages[0]!;
  const content = message.template.render(message.values);
  expect(content.subject).toBe("Record changed");
  expect(content.blocks).toContainEqual({
    type: "button",
    label: "Open the record",
    link: "https://broccoli.example.com/records/record",
    hint: "See what changed.",
  });
  expect(content.footer).toBe(`Sent to ${bo.email} because you own this record.`);
  expect(template.readValues).toHaveBeenCalledWith(
    expect.objectContaining({ user: expect.objectContaining({ employeeId: bo.id }) as unknown }),
    "record",
  );
});

test("never reads the module's values for a recipient whose scope does not reach the record", async ({
  orm,
  seed,
}) => {
  await seed.mailSettings();
  const bo = await joinedEmployee(seed, "bo");
  const cy = await joinedEmployee(seed, "cy");
  const template = recordTemplate({ title: "Record changed" });
  const flow = moduleFlow(orm, { ownerId: cy.id, readerId: bo.id, template });

  await flow.notify();
  await flow.deliver();

  expect(flow.mail.messages).toEqual([]);
  expect(template.readValues).not.toHaveBeenCalled();
});

test("does not email an employee who has no user", async ({ orm, seed }) => {
  await seed.mailSettings();
  const invited = await seed.employee();
  const template = recordTemplate({ title: "Record changed" });
  const flow = moduleFlow(orm, { ownerId: invited.id, readerId: invited.id, template });

  await flow.notify();
  await flow.deliver();

  expect(flow.mail.messages).toEqual([]);
});

test("does not email from a run on another record type that names the module's key", async ({
  orm,
  seed,
}) => {
  await seed.mailSettings();
  const bo = await joinedEmployee(seed, "bo");
  const template = recordTemplate({ title: "Record changed" });
  const flow = moduleFlow(orm, { ownerId: bo.id, readerId: bo.id, template });

  await flow.notify("other_example");
  await flow.deliver();

  expect(flow.mail.messages).toEqual([]);
});

test("sends a record value as text in the subject, a paragraph and a note", async ({
  orm,
  seed,
}) => {
  await seed.mailSettings();
  const bo = await joinedEmployee(seed, "bo");
  const template = recordTemplate({ title: hostile });
  const flow = moduleFlow(orm, { ownerId: bo.id, readerId: bo.id, template });

  await flow.notify();
  await flow.deliver();

  const message = flow.mail.messages[0]!;
  const content = message.template.render(message.values);
  const { html, text } = renderEmail(content, "https://broccoli.example.com");
  expect(content.subject).toBe(hostile);
  expect(html).toContain("&lt;img");
  expect(html).not.toContain("<img src=x");
  expect(text).toContain(hostile);
});

test("drops an email whose action leaves the instance without a retry", async ({ orm, seed }) => {
  await seed.mailSettings();
  const bo = await joinedEmployee(seed, "bo");
  const template = recordTemplate({ title: "Record changed", path: "//evil.example" });
  const flow = moduleFlow(orm, { ownerId: bo.id, readerId: bo.id, template });

  await flow.notify();

  expect(await flow.deliver()).toHaveLength(1);
  expect(flow.mail.messages).toEqual([]);
});

async function joinedEmployee(seed: TestSeed, name: string) {
  const user = await seed.user({ email: `${name}.personal@example.com` });
  return seed.employee({ email: `${name}@example.com`, userId: user.id });
}

/** A module template whose values are fixed; `readValues` counts its calls. */
function recordTemplate({ title, path = "/records/record" }: { title: string; path?: string }) {
  return {
    recordType: "example",
    readValues: vi.fn(() => Promise.resolve({ values: { title }, senderName: null })),
    render: (values) => ({
      subject: values.title,
      blocks: [
        { type: "paragraph", text: values.title },
        { type: "note", text: values.title, author: "Ann" },
      ],
      action: { label: "Open the record", path, hint: "See what changed." },
      reason: "you own this record",
    }),
  } satisfies NotificationEmailTemplate<{ title: string }>;
}

function moduleFlow(
  orm: Orm,
  {
    ownerId,
    readerId,
    template,
  }: { ownerId: string; readerId: string; template: NotificationEmailTemplate<{ title: string }> },
) {
  // Readable only by `readerId`, so a send can only pass with the recipient's own context.
  const registration: RecordTypeRegistration = {
    ...READABLE_EXAMPLE_REGISTRATION,
    readableIds: (ctx, ids) =>
      Promise.resolve(new Set(ctx.user?.employeeId === readerId ? ids : [])),
    processes: {
      readSubjects: () => Promise.resolve(new Map([["record", null]])),
      employeeFields: ["owner"],
      readEmployees: () => Promise.resolve({ owner: ownerId }),
    },
  };
  const recordTypes = { example: registration, other_example: registration };
  const people = createNotificationPeopleAdapter({ orm, profiles: PERMISSION_PROFILES });
  const flow = notificationFlow(orm, {
    today: () => calendarDate("2026-12-08"),
    recordTypes,
    emailTemplates: moduleEmailTemplates(
      [{ id: "acme.test", emailTemplates: { [key]: template } }],
      {
        readRecipientSecurity: (employeeId) => people.readRecipientSecurity(employeeId),
        isReadable: async (ctx, recordType, recordId) =>
          (
            await readableAmong(ctx, recordTypes[recordType as keyof typeof recordTypes], [
              recordId,
            ])
          )(recordId),
      },
    ),
  });
  return {
    ...flow,
    notify(recordType: keyof typeof recordTypes = "example") {
      return flow.transact((tx) =>
        flow.notifications.actions["notifications.notify"]!.run(SYSTEM, tx, {
          run: {
            id: "run",
            recordType,
            recordId: "record",
            subjectEmployeeId: null,
            triggerEvent: null,
          },
          step: { key: "step" },
          params: { recipient: { kind: "record_employee", field: "owner" }, emailTemplateKey: key },
          author: SYSTEM,
          cause: { kind: "PROCESS_RUN", ref: "run" },
        }),
      );
    },
  };
}
