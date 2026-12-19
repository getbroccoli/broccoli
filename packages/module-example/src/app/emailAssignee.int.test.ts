import type { Orm } from "@getbroccoli/sdk/db";
import type { Notifications } from "@getbroccoli/sdk/notifications";
import type { Records, RecordType } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  calendarDate,
  createNotificationPeopleAdapter,
  createRecordPortService,
  employeeRecordType,
  employeesHandle,
  exampleModule,
  exampleProfiles,
  expect,
  moduleEmailTemplates,
  notificationFlow,
  recordHistory,
  recordsHandle,
  renderEmail,
  seedItem,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";
import { itemRepository } from "../db";

test("emails a joined assignee about their item", async ({ orm, seed }) => {
  await seed.mailSettings();
  const { flow, grantsOf, run, rowOf } = emailPage(orm);
  const ben = await seed.employee({ firstName: "Ben", lastName: "Cole" });
  const samuel = await joinedEmployee(seed, "Samuel", "Hart", "samuel");
  await seed.employee({ firstName: "Ada", lastName: "Lane" });
  const itemId = await seedItem(orm, {
    reference: "C-4",
    assigneeId: samuel.id,
    status: "planned",
  });
  const coordinator = signedIn(orm, {
    employeeId: ben.id,
    grants: grantsOf("acme.example.COORDINATOR"),
  });

  expect(await run(coordinator, itemId)).toEqual({ message: "Email sent" });
  await flow.deliver();

  expect(flow.mail.messages).toHaveLength(1);
  const message = flow.mail.messages[0]!;
  expect(message.to).toBe(samuel.email);
  const content = message.template.render(message.values);
  expect(content.subject).toBe("You are assigned C-4");
  expect(content.blocks).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: "paragraph", text: "C-4 is assigned to you." }),
      expect.objectContaining({
        type: "button",
        label: "Open the item",
        link: "https://broccoli.example.com/items/C-4",
      }),
    ]),
  );
  expect(content.footer).toContain(samuel.email);
  expect(content.footer).toContain("you are assigned this item");
  expect(await rowOf(itemId)).toMatchObject({
    reference: "C-4",
    assigneeId: samuel.id,
    status: "planned",
  });
  expect((await recordHistory.read(orm, "acme.example.Item", itemId, {})).edges).toEqual([]);
});

test("emails the assignee through the context bound to the write transaction", async ({
  orm,
  seed,
}) => {
  await seed.mailSettings();
  const realRecords = recordsHandle(orm);
  let rebound: SecurityContext | undefined;
  const records: Records = {
    ...realRecords,
    securityForWrite(ctx, tx) {
      const context = realRecords.securityForWrite(ctx, tx);
      rebound = context;
      return context;
    },
  };
  const { flow, grantsOf, run } = emailPage(orm, {
    records,
    wrapNotifications: (notifications) => ({
      ...notifications,
      forPageAction(ctx, tx) {
        return {
          notify(notice) {
            if (!rebound || ctx !== rebound) {
              throw new Error("The page action did not email through the bound context.");
            }
            return notifications.forPageAction(ctx, tx).notify(notice);
          },
        };
      },
    }),
  });
  const ben = await seed.employee({ firstName: "Ben", lastName: "Cole" });
  const samuel = await joinedEmployee(seed, "Samuel", "Hart", "samuel");
  const itemId = await seedItem(orm, {
    reference: "C-4",
    assigneeId: samuel.id,
    status: "planned",
  });
  const coordinator = signedIn(orm, {
    employeeId: ben.id,
    grants: grantsOf("acme.example.COORDINATOR"),
  });

  expect(await run(coordinator, itemId)).toEqual({ message: "Email sent" });
  await flow.deliver();

  expect(flow.mail.messages).toHaveLength(1);
  expect(flow.mail.messages[0]!.to).toBe(samuel.email);
});

test("shows a hostile item reference as text in the assignment email", async ({ orm, seed }) => {
  await seed.mailSettings();
  const { flow, grantsOf, run, rowOf } = emailPage(orm);
  const reference = "<img src=x onerror=alert(1)>";
  const ben = await seed.employee({ firstName: "Ben", lastName: "Cole" });
  const samuel = await joinedEmployee(seed, "Samuel", "Hart", "samuel");
  const itemId = await seedItem(orm, {
    reference,
    assigneeId: samuel.id,
    status: "planned",
  });
  const coordinator = signedIn(orm, {
    employeeId: ben.id,
    grants: grantsOf("acme.example.COORDINATOR"),
  });

  await run(coordinator, itemId);
  await flow.deliver();

  const message = flow.mail.messages[0]!;
  const content = message.template.render(message.values);
  expect(content.subject).toContain(reference);
  const paragraphs = content.blocks.flatMap((block) =>
    block.type === "paragraph" ? [block.text] : [],
  );
  expect(paragraphs.join("\n")).toContain(reference);
  const { html, text } = renderEmail(content, "https://broccoli.example.com");
  expect(html).toContain("&lt;img");
  expect(html).not.toContain("<img src=x");
  expect(text).toContain(reference);
  expect(await rowOf(itemId)).toMatchObject({
    reference,
    assigneeId: samuel.id,
    status: "planned",
  });
});

test("refuses an item with nobody to email", async ({ orm, seed }) => {
  const { flow, grantsOf, run, rowOf } = emailPage(orm);
  const ben = await seed.employee({ firstName: "Ben", lastName: "Cole" });
  const itemId = await seedItem(orm, { reference: "C-4", assigneeId: null });
  const coordinator = signedIn(orm, {
    employeeId: ben.id,
    grants: grantsOf("acme.example.COORDINATOR"),
  });

  await expect(run(coordinator, itemId)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This item has nobody to email.",
  });
  expect(flow.queuedJobs).toEqual([]);
  expect(await rowOf(itemId)).toMatchObject({
    reference: "C-4",
    assigneeId: null,
    status: "planned",
  });
});

test("refuses emailing the caller about their own item", async ({ orm, seed }) => {
  const { flow, grantsOf, run, rowOf } = emailPage(orm);
  const ben = await joinedEmployee(seed, "Ben", "Cole", "ben");
  const itemId = await seedItem(orm, {
    reference: "C-4",
    assigneeId: ben.id,
    status: "planned",
  });
  const coordinator = signedIn(orm, {
    employeeId: ben.id,
    grants: grantsOf("acme.example.COORDINATOR"),
  });

  await expect(run(coordinator, itemId)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "You can't email yourself about this item.",
  });
  expect(flow.queuedJobs).toEqual([]);
  expect(await rowOf(itemId)).toMatchObject({
    reference: "C-4",
    assigneeId: ben.id,
    status: "planned",
  });
});

test("refuses a caller without the coordinator grants", async ({ orm, seed }) => {
  const { flow, grantsOf, run, rowOf } = emailPage(orm);
  const ben = await seed.employee({ firstName: "Ben", lastName: "Cole" });
  const samuel = await joinedEmployee(seed, "Samuel", "Hart", "samuel");
  const itemId = await seedItem(orm, {
    reference: "C-4",
    assigneeId: samuel.id,
    status: "planned",
  });
  const employee = signedIn(orm, {
    employeeId: ben.id,
    grants: grantsOf("EMPLOYEE"),
  });

  await expect(run(employee, itemId)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "You are not allowed to do this.",
  });
  expect(flow.queuedJobs).toEqual([]);
  expect(await rowOf(itemId)).toMatchObject({
    reference: "C-4",
    assigneeId: samuel.id,
    status: "planned",
  });
});

test("refuses an item that does not exist", async ({ orm, seed }) => {
  const { flow, grantsOf, run } = emailPage(orm);
  const ben = await seed.employee({ firstName: "Ben", lastName: "Cole" });
  const coordinator = signedIn(orm, {
    employeeId: ben.id,
    grants: grantsOf("acme.example.COORDINATOR"),
  });

  await expect(run(coordinator, "00000000-0000-4000-8000-000000000001")).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "There is no such item.",
  });
  expect(flow.queuedJobs).toEqual([]);
});

async function joinedEmployee(seed: TestSeed, firstName: string, lastName: string, name: string) {
  const user = await seed.user({ email: `${name}.personal@example.com` });
  return seed.employee({
    email: `${name}@example.com`,
    userId: user.id,
    firstName,
    lastName,
  });
}

function emailPage(
  orm: Orm,
  {
    records = recordsHandle(orm),
    wrapNotifications = (notifications: Notifications) => notifications,
  }: {
    records?: Records;
    wrapNotifications?: (notifications: Notifications) => Notifications;
  } = {},
) {
  const base = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records,
  });
  const grantsOf = (key: string) =>
    key === "EMPLOYEE"
      ? base.permissions.grants!.EMPLOYEE!
      : base.permissions.profiles!.find((profile) => profile.key === key)!.grants;
  const recordTypes = { ...base.recordTypes, employee: employeeRecordType(orm) };
  const people = createNotificationPeopleAdapter({ orm, profiles: exampleProfiles(base) });
  const ports = createRecordPortService(recordTypes);
  const emailTemplates = moduleEmailTemplates(
    [{ id: "acme.example", emailTemplates: base.emailTemplates }],
    {
      readRecipientSecurity: (employeeId) => people.readRecipientSecurity(employeeId),
      isReadable: async (ctx, recordType, recordId) =>
        (await ports.readRecordsByIds(ctx, recordType as RecordType, [recordId])).length > 0,
    },
  );
  const flow = notificationFlow(orm, {
    today: () => calendarDate("2026-12-08"),
    recordTypes,
    emailTemplates,
  });
  const example = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records,
    notifications: wrapNotifications(flow.notifications),
  });
  const action = example.pageActions["acme.example.emailAssignee"];
  return {
    flow,
    grantsOf,
    run: (ctx: SecurityContext, itemId: string) =>
      flow.transact((tx) => action.run(ctx, tx, { itemId })),
    rowOf: async (itemId: string) => (await itemRepository(orm).findByIds([itemId]))[0],
  };
}
